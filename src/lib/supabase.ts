import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const crewId = import.meta.env.VITE_CREW_ID as string | undefined

/** 셋 다 있어야 켜진다. 하나라도 없으면 로컬 전용으로 조용히 동작한다. */
export function isSupabaseConfigured(): boolean {
  return !!(url && anonKey && crewId)
}

let client: SupabaseClient | null = null

/**
 * anon key는 클라이언트에 그대로 노출된다. 이 앱의 권한 모델은 로그인이 아니라
 * "크루 id(join_code)를 아는 것"이라, 매 요청에 x-crew-id 헤더를 실어 보내고
 * RLS(docs/db.md)가 그 값과 행의 crew_id를 대조한다.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!client) {
    client = createClient(url!, anonKey!, {
      global: { headers: { 'x-crew-id': crewId! } },
    })
  }
  return client
}

export function getCrewId(): string {
  return crewId!
}
