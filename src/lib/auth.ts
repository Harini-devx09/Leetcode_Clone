import { NextRequest } from 'next/server'
import { supabase } from '@/src/utils/supabaseClient'

export async function getAuthenticatedUser(request: NextRequest) {
  // 1. Check Authorization header
  const authHeader = request.headers.get('Authorization')
  let token: string | null = null
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7)
  }

  // 2. Fallback to cookies (Supabase client sets these automatically)
  if (!token) {
    const cookiesHeader = request.headers.get('cookie') || ''
    const parsedCookies: Record<string, string> = {}
    cookiesHeader.split(';').forEach((cookie) => {
      const parts = cookie.split('=')
      if (parts.length >= 2) {
        parsedCookies[parts[0].trim()] = parts.slice(1).join('=').trim()
      }
    })

    // Supabase cookies start with 'sb-' and end with '-auth-token' or have chunked suffixes like '.0', '.1'
    const authCookieKey = Object.keys(parsedCookies).find(
      (key) => key.startsWith('sb-') && key.includes('-auth-token')
    )
    if (authCookieKey && parsedCookies[authCookieKey]) {
      try {
        const rawVal = decodeURIComponent(parsedCookies[authCookieKey])
        const parsed = JSON.parse(rawVal)
        if (Array.isArray(parsed)) {
          token = parsed[0]
        } else if (parsed && typeof parsed === 'object' && parsed.access_token) {
          token = parsed.access_token
        }
      } catch (err) {
        // Ignore cookie parsing issues
      }
    }
  }

  if (!token) return null

  try {
    const { data: { user }, error } = await supabase.auth.getUser(token)
    if (error || !user) return null
    return user
  } catch {
    return null
  }
}
