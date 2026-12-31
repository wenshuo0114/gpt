function emptyQuery(): Record<string, unknown> {
  const query: Record<string, unknown> = {}
  const self = () => query
  for (const name of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'ilike', 'order', 'range', 'limit']) {
    query[name] = self
  }
  query.maybeSingle = () => Promise.resolve({ data: null, error: null })
  query.then = (
    resolve: (value: { data: never[]; error: null; count: number }) => unknown,
    reject?: (reason: unknown) => unknown,
  ) => Promise.resolve({ data: [], error: null, count: 0 }).then(resolve, reject)
  return query
}

const disabled = {
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getClaims: async () => ({ data: null, error: { message: '云端账号已关闭' } }),
  },
  from: () => emptyQuery(),
  rpc: async () => ({ data: null, error: { message: '云端库已关闭' } }),
}

export const supabaseAdmin = disabled
