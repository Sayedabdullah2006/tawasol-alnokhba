import type { SupabaseClient, User } from '@supabase/supabase-js'

const PER_PAGE = 1000

/** auth.admin.listUsers() returns only its first page; this walks all of them. */
export async function listAllAuthUsers(service: Pick<SupabaseClient, 'auth'>): Promise<User[]> {
  const users: User[] = []
  for (let page = 1; ; page++) {
    const { data, error } = await service.auth.admin.listUsers({ page, perPage: PER_PAGE })
    if (error) throw error
    // Stop on an empty page, not a short one: the server may cap the page size.
    if (data.users.length === 0) return users
    users.push(...data.users)
  }
}
