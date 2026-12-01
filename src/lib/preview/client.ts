/**
 * PREVIEW ONLY. With NEXT_PUBLIC_UI_PREVIEW=1 in ui-v2/.env.local, every Supabase client in ui-v2
 * (server, admin, browser) is this one: always signed in as the demo owner, reading and writing the
 * demo tables in memory. No keys, no sign-in, no email check. Writes last until the dev server
 * restarts (the browser keeps its own copy). It never talks to a real database.
 */
import { fakeDb, type Row } from "./fake-db";
import { PREVIEW_USER, previewTables } from "./seed";

export function isPreviewMode(): boolean {
  return process.env.NEXT_PUBLIC_UI_PREVIEW === "1";
}

const user = {
  id: PREVIEW_USER.id,
  email: PREVIEW_USER.email,
  aud: "authenticated",
  role: "authenticated",
  app_metadata: { provider: "email" },
  user_metadata: { full_name: PREVIEW_USER.full_name },
  created_at: new Date(0).toISOString(),
};
const session = { access_token: "preview", refresh_token: "preview", token_type: "bearer", expires_in: 3600, user };
const ok = <T>(data: T) => Promise.resolve({ data, error: null });

function createPreviewClient() {
  const tables = previewTables();
  const db = fakeDb(tables);

  const channel = {
    on: () => channel,
    subscribe: (callback?: (status: string) => void) => (callback?.("SUBSCRIBED"), channel),
    unsubscribe: () => ok("ok"),
    send: () => ok("ok"),
    track: () => ok("ok"),
  };

  const bucket = {
    upload: (path: string) => ok({ path }),
    remove: () => ok([]),
    list: () => ok([]),
    download: () => ok(new Blob()),
    createSignedUrl: () => ok({ signedUrl: "" }),
    createSignedUrls: (paths: string[]) => ok(paths.map((path) => ({ path, signedUrl: "" }))),
    createSignedUploadUrl: (path: string) => ok({ path, token: "preview", signedUrl: "" }),
    uploadToSignedUrl: (path: string) => ok({ path }),
    getPublicUrl: () => ({ data: { publicUrl: "" } }),
  };

  return {
    from: db.from,
    rpc: (_name: string, _args?: Row) => ok(null),
    auth: {
      getUser: () => ok({ user }),
      getSession: () => ok({ session }),
      getClaims: () => ok({ claims: { sub: user.id, email: user.email } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
      signOut: () => Promise.resolve({ error: null }),
      signInWithPassword: () => ok({ user, session }),
      signInWithOAuth: () => ok({ provider: "google", url: "/dashboard" }),
      signUp: () => ok({ user, session }),
      updateUser: () => ok({ user }),
      resetPasswordForEmail: () => ok({}),
      exchangeCodeForSession: () => ok({ user, session }),
      verifyOtp: () => ok({ user, session }),
      admin: {
        getUserById: () => ok({ user }),
        listUsers: () => ok({ users: [user] }),
        createUser: () => ok({ user }),
        updateUserById: () => ok({ user }),
        deleteUser: () => ok({}),
        generateLink: () => ok({ properties: { action_link: "" }, user }),
      },
    },
    storage: { from: () => bucket },
    channel: () => channel,
    removeChannel: () => ok("ok"),
    removeAllChannels: () => ok([]),
    functions: { invoke: () => ok(null) },
  };
}

// One copy per server process, kept across hot reloads, so a write shows on the next page load.
const globalStore = globalThis as unknown as { __uiPreviewClient?: ReturnType<typeof createPreviewClient> };

/** The preview client, typed as whatever Supabase client the caller expects. */
export function previewClient<T>(): T {
  globalStore.__uiPreviewClient ??= createPreviewClient();
  return globalStore.__uiPreviewClient as unknown as T;
}
