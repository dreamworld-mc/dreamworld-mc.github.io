import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { NewsPost } from './types'
import { DEMO_NEWS } from '../data/demoNews'

// В демо-режиме новости живут в памяти, чтобы можно было проверить публикацию
const demoStore: NewsPost[] = [...DEMO_NEWS]
export function addDemoNews(post: Omit<NewsPost, 'id' | 'created_at'>) {
  demoStore.unshift({ ...post, id: `demo-${Date.now()}`, created_at: new Date().toISOString() })
  demoStore.sort((a, b) => Number(b.pinned) - Number(a.pinned))
}

export function useNews(limit?: number) {
  const [news, setNews] = useState<NewsPost[]>([])
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!supabase) {
      setNews(limit ? demoStore.slice(0, limit) : [...demoStore])
      setLoading(false)
      return
    }
    let q = supabase
      .from('news')
      .select('id,title,body,tag,pinned,created_at,author:profiles(nickname)')
      .order('pinned', { ascending: false })
      .order('created_at', { ascending: false })
    if (limit) q = q.limit(limit)
    const { data } = await q
    setNews((data as unknown as NewsPost[]) ?? [])
    setLoading(false)
  }, [limit])

  useEffect(() => {
    load()
  }, [load])

  return { news, loading, reload: load }
}
