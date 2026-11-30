import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendEmailVerification,
  User,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  collection,
  getDocs,
  addDoc,
  setDoc,
  doc,
  deleteDoc,
  query,
  Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import { BlogPost } from '../types';
import { slugify } from './slugify';
import { parsePolishDateToIso } from '../hooks/usePageSeo';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    // Wymuszenie long-polling zapobiega 10-sekundowemu timeoutowi WebChannel
    // w środowiskach z proxy, firewallami lub zagnieżdżonych iframe'ach.
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);

export const DEFAULT_ADMIN_EMAIL = 'psycholog.jankiewicz@gmail.com';
export const ALLOWED_ADMIN_EMAILS = [
  'psycholog.jankiewicz@gmail.com',
  'marcin.jankiewicz@gmail.com',
] as const;

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return (ALLOWED_ADMIN_EMAILS as readonly string[]).includes(email.trim().toLowerCase());
}

export async function signInAdmin(email: string, password: string): Promise<User> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  if (!isAuthorizedAdminEmail(credential.user.email)) {
    await signOut(auth);
    throw new Error('auth/unauthorized-email');
  }
  return credential.user;
}

export async function signOutAdmin(): Promise<void> {
  await signOut(auth);
}

export async function sendAdminVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('auth/no-current-user');
  }
  await sendEmailVerification(auth.currentUser);
}

export function subscribeToAdminAuth(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (user && isAuthorizedAdminEmail(user.email)) {
      callback(user);
    } else {
      callback(null);
    }
  });
}

// Collection Reference
const BLOG_COLLECTION = 'blog_posts';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const currentUser = auth.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: currentUser?.uid ?? null,
      email: currentUser?.email ?? null,
      emailVerified: currentUser?.emailVerified ?? null,
      isAnonymous: currentUser?.isAnonymous ?? null,
      tenantId: currentUser?.tenantId ?? null,
      providerInfo:
        currentUser?.providerData.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export function sortBlogPosts<T extends Pick<BlogPost, 'isPinned' | 'date' | 'updatedAt' | 'title'>>(
  posts: T[]
): T[] {
  return [...posts].sort((a, b) => {
    if (a.isPinned && !b.isPinned) return -1;
    if (!a.isPinned && b.isPinned) return 1;
    const isoA = parsePolishDateToIso(a.updatedAt || a.date);
    const isoB = parsePolishDateToIso(b.updatedAt || b.date);
    const dateDiff = isoB.localeCompare(isoA);
    if (dateDiff !== 0) return dateDiff;
    return (a.title || '').localeCompare(b.title || '', 'pl');
  });
}

/**
 * Fetch all blog posts from Firestore, ordered by pin status then descending publication date.
 */
export async function fetchBlogPosts(): Promise<BlogPost[]> {
  try {
    const q = query(collection(db, BLOG_COLLECTION));
    const querySnapshot = await getDocs(q);
    const posts: BlogPost[] = [];

    querySnapshot.forEach((docSnap) => {
      const data = docSnap.data();
      const postTitle = data.title || '';
      posts.push({
        id: docSnap.id,
        slug: data.slug || slugify(postTitle) || docSnap.id,
        title: postTitle,
        category: data.category || 'Inne',
        excerpt: data.excerpt || '',
        content: data.content || '',
        image: data.image || undefined,
        imagePlaceholderStyle: data.imagePlaceholderStyle || undefined,
        date: data.date || '',
        updatedAt: data.updatedAt || undefined,
        readTime: data.readTime || '',
        isPinned: !!data.isPinned,
      });
    });

    return sortBlogPosts(posts);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, BLOG_COLLECTION);
    return []; // Never reached
  }
}

/**
 * Save or update a blog post in Firestore.
 */
export async function saveBlogPost(post: BlogPost): Promise<BlogPost> {
  try {
    const rawSlug = slugify(post.slug || post.title) || `artykul-${Date.now()}`;
    const resolvedSlug = rawSlug.slice(0, 200);
    const postData = {
      slug: resolvedSlug,
      title: post.title.trim().slice(0, 240),
      category: (post.category || 'Inne').trim().slice(0, 80),
      excerpt: (post.excerpt || '').trim().slice(0, 600),
      content: post.content.slice(0, 100000),
      image: post.image ? post.image.slice(0, 900000) : null,
      imagePlaceholderStyle: post.imagePlaceholderStyle
        ? post.imagePlaceholderStyle.slice(0, 200)
        : null,
      date: (post.date || new Date().toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }))
        .trim()
        .slice(0, 60),
      readTime: (post.readTime || '1 min czytania').trim().slice(0, 60),
      isPinned: !!post.isPinned,
    };

    if (post.id && !post.id.startsWith('temp-') && post.id.length > 5) {
      // Update existing document
      await setDoc(doc(db, BLOG_COLLECTION, post.id), postData, { merge: true });
      return { ...post, slug: resolvedSlug };
    } else {
      // Create new document with auto-generated ID
      const docRef = await addDoc(collection(db, BLOG_COLLECTION), postData);
      return {
        ...post,
        id: docRef.id,
        slug: resolvedSlug,
      };
    }
  } catch (error) {
    handleFirestoreError(
      error,
      post.id ? OperationType.UPDATE : OperationType.CREATE,
      BLOG_COLLECTION
    );
    throw error; // Never reached
  }
}

/**
 * Delete a blog post from Firestore.
 */
export async function deleteBlogPost(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, BLOG_COLLECTION, id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${BLOG_COLLECTION}/${id}`);
  }
}

export function createSlug(title: string): string {
  return slugify(title);
}