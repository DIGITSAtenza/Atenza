export interface AuthUser {
  id: string
  email?: string
}

export interface OrgFeedKv {
  get: <ExpectedValue = unknown>(key: string, type: 'json') => Promise<ExpectedValue | null>
  put: (key: string, value: string, options?: { expirationTtl?: number }) => Promise<void>
}

export interface Env {
  SUPABASE_URL: string
  SUPABASE_ANON_KEY: string
  SUPABASE_SERVICE_ROLE_KEY: string
  ORG_FEED_CACHE?: OrgFeedKv
  ORG_FEED_FILLS?: {
    getByName(key: string): { fetch(request: Request): Promise<Response> }
  }
  FINANCE_ENABLED?: string
  ALLOWED_ORIGINS?: string
  ANDROID_SHA256_CERT_FINGERPRINT?: string
  ANDROID_PACKAGE_NAME?: string
}

export interface Variables {
  token: string
  authUser: AuthUser
}

export type AppEnv = {
  Bindings: Env
  Variables: Variables
}
