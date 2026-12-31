import { createMiddleware } from '@tanstack/react-start'

export const requireSupabaseAuth = createMiddleware({ type: 'function' }).server(
  async () => {
    throw new Error('云端账号已关闭，这一份不再连接。')
  },
)
