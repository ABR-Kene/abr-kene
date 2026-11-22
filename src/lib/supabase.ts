import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY in .env')
}

export const supabase = createClient(url, key)

export const BUCKETS = { images: 'images', files: 'files' } as const

/** Where password-reset emails send the user back to (no #hash: supabase-js reads the token from it). */
export const authRedirectUrl = () => `${window.location.origin}${window.location.pathname}`
