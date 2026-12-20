// Лента новостей: посты, реакции, комментарии, просмотры.
// Без Supabase (демо-режим) всё хранится в браузере.
import { supabase } from './supabase'
import { uploadAttachments } from './api'
import type { Profile, Role } from './types'

export type PostKind = 'news' | 'ad'
export type PostStatus = 'pending' | 'published' | 'rejected'
export type FeedFilter = 'all' | 'news' | 'ad' | 'review'

export interface PostAuthor {
  id: string
  nickname: string
  role: Role
}

/** Форматирование текста из Telegram (смещения — в символах UTF-16, как в JS-строках) */
export interface TextEntity {
  type: string
  offset: number
  length: number
  url?: string
}

export interface Post {
  id: string
  kind: PostKind
  status: PostStatus
  body: string
  entities: TextEntity[] | null
  media: string[]
  source: 'site' | 'telegram'
  tg_url: string | null
  pinned: boolean
  views: number
  created_at: string
  published_at: string | null
  edited_at: string | null
  reject_reason: string | null
  author: PostAuthor | null
  reactions: { emoji: string; count: number }[]
  my_reaction: string | null
  comments: number
  /** до трёх последних комментаторов — для аватарок */
  commenters?: Commenter[]
  /** подпись автора поста в Telegram-канале */
  signature?: string | null
  /** пост — ответ на другой пост канала (цитата сверху, как в Telegram) */
  reply?: PostReply | null
}

export interface PostReply {
  /** null — исходный пост удалён или не перенесён на сайт */
  id: string | null
  body: string | null
  media: string | null
  url?: string | null
}

export interface Commenter {
  name: string
  /** аватарка из Telegram; у игроков сайта — голова скина по нику */
  avatar: string | null
  tg: boolean
}

/** Автор комментария из обсуждения Telegram-канала */
export interface TgAuthor {
  name: string
  avatar: string | null
  color: number | null
}

export interface PostComment {
  id: string
  body: string
  created_at: string
  author: PostAuthor | null
  tg?: TgAuthor | null
  entities?: TextEntity[] | null
  media?: string[]
  /** файл, голосовое или видео — открываются в Telegram */
  doc?: { title: string; size?: string; url: string } | null
  reply?: { name: string | null; body: string; media: boolean; doc: string | null } | null
}

export const REACTIONS = ['👍', '❤️', '🔥', '❤️‍🔥', '⚡', '🏆', '😂', '😮', '😢', '🎉', '👎', '🤝']
export const MAX_POST = 4096
export const PAGE = 15

const ERRORS: Record<string, string> = {
  'too many pending': 'На проверке уже 3 твоих объявления. Дождись решения по ним.',
  'too fast': 'Слишком часто. Подожди минуту.',
  'empty post': 'Пост пустой: добавь текст или фото.',
  forbidden: 'Нет доступа.',
  'not pending': 'Это объявление уже проверили.',
}
const fail = (e: { message: string }) => {
  const key = Object.keys(ERRORS).find((k) => e.message.includes(k))
  return new Error(key ? ERRORS[key] : e.message)
}

const staff = (me: Profile | null) => me?.role === 'admin' || me?.role === 'moderator'

// ---------------- Демо ----------------

interface DemoFeed {
  posts: (Omit<Post, 'reactions' | 'my_reaction' | 'comments' | 'author' | 'reply'> & {
    author_id: string | null
    reply_id?: string
    tg_reactions?: Record<string, number>
  })[]
  reactions: { post_id: string; profile_id: string; emoji: string }[]
  comments: {
    id: string
    post_id: string
    author_id: string | null
    body: string
    created_at: string
    tg?: TgAuthor
    reply_to?: string
    doc?: PostComment['doc']
  }[]
}
const FEED_KEY = 'dw-demo-feed-v3'
const ago = (h: number) => new Date(Date.now() - h * 3_600_000).toISOString()
const AUTHORS: Record<string, PostAuthor> = {
  mrgr1zzx: { id: 'mrgr1zzx', nickname: 'mrgr1zzx', role: 'admin' },
  steve: { id: 'steve', nickname: 'Steve', role: 'moderator' },
  alex_builder: { id: 'alex_builder', nickname: 'Alex_Builder', role: 'player' },
  notch_fan: { id: 'notch_fan', nickname: 'Notch_Fan', role: 'player' },
}

function demoSeed(): DemoFeed {
  const base = {
    entities: null,
    media: [] as string[],
    tg_url: null,
    pinned: false,
    views: 0,
    edited_at: null,
    reject_reason: null,
    status: 'published' as PostStatus,
  }
  const posts: DemoFeed['posts'] = [
    {
      ...base,
      id: 'p1',
      kind: 'news',
      source: 'telegram',
      body: '🎉 Сервер обновлён до версии 26.2!\n\nЧто нового:\n• новая сборка модов v6.0 — скачать можно на сайте;\n• расширили границу мира до 10 000 блоков;\n• починили лаги на спавне.\n\nЕсли что-то сломалось — пишите в бота @Dreamworld_tickets_bot.',
      entities: null,
      tg_url: 'https://t.me/DreamWorldNews/120',
      pinned: true,
      views: 214,
      tg_reactions: { '⚡': 4, '🏆': 1 },
      signature: 'mrgr1zz',
      created_at: ago(30),
      published_at: ago(30),
      author_id: null,
    },
    {
      ...base,
      id: 'p5',
      kind: 'news',
      source: 'telegram',
      body: '🛠 Сервер успешно обновлён!\n\nВсё готово, заходите. Не забудьте скачать новую сборку — со старой не пустит.',
      tg_url: 'https://t.me/DreamWorldNews/121',
      views: 188,
      created_at: ago(28),
      published_at: ago(28),
      author_id: null,
      reply_id: 'p1',
    },
    {
      ...base,
      id: 'p2',
      kind: 'news',
      source: 'site',
      body: 'В субботу в 18:00 по МСК строим главный хаб в Аду. Сбор у спавна — берите кирки, еду и побольше незерита. Всем участникам — по 10 АР из банка сервера.',
      views: 156,
      created_at: ago(20),
      published_at: ago(20),
      author_id: 'mrgr1zzx',
    },
    {
      ...base,
      id: 'p3',
      kind: 'ad',
      source: 'site',
      body: 'Продаю светокамень и кварц оптом, 64 штуки — 2 АР. Лавка на ветке «Северная», станция «Мельница». Пишите в Discord: alex_builder',
      views: 61,
      created_at: ago(8),
      published_at: ago(6),
      author_id: 'alex_builder',
    },
    {
      ...base,
      id: 'p4',
      kind: 'ad',
      source: 'site',
      status: 'pending',
      body: 'Ищу людей в город у моря! Нужны строители и фермеры, дом и ресурсы на старте дам.',
      created_at: ago(1),
      published_at: null,
      author_id: 'notch_fan',
    },
  ]
  // форматирование как у поста из Telegram
  const b = posts[0].body
  const bold = 'Сервер обновлён до версии 26.2!'
  const bot = '@Dreamworld_tickets_bot'
  posts[0].entities = [
    { type: 'bold', offset: b.indexOf(bold), length: bold.length },
    { type: 'mention', offset: b.indexOf(bot), length: bot.length },
  ]
  return {
    posts,
    reactions: [
      { post_id: 'p1', profile_id: 'steve', emoji: '🔥' },
      { post_id: 'p1', profile_id: 'alex_builder', emoji: '🔥' },
      { post_id: 'p1', profile_id: 'notch_fan', emoji: '❤️' },
      { post_id: 'p2', profile_id: 'alex_builder', emoji: '👍' },
    ],
    comments: [
      { id: 'c1', post_id: 'p1', author_id: 'alex_builder', body: 'Наконец-то! Спасибо за починку спавна 🙏', created_at: ago(29) },
      { id: 'c2', post_id: 'p1', author_id: 'steve', body: 'Сборку не забудьте обновить, со старой не пустит.', created_at: ago(28) },
      {
        id: 'c3',
        post_id: 'p1',
        author_id: null,
        tg: { name: 'AnnVi', avatar: null, color: 3 },
        body: 'А где скачать новую сборку?',
        created_at: ago(27.5),
      },
      {
        id: 'c4',
        post_id: 'p1',
        author_id: null,
        tg: { name: 'Разговоры DreamWorld’a 🙈', avatar: null, color: 5 },
        body: '',
        doc: { title: 'update 0.2.rar', size: '2.7 MB', url: 'https://t.me/DreamWorldNews' },
        reply_to: 'c3',
        created_at: ago(27),
      },
    ],
  }
}
const readFeed = (): DemoFeed => {
  try {
    const raw = localStorage.getItem(FEED_KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* пересоздадим */
  }
  const s = demoSeed()
  localStorage.setItem(FEED_KEY, JSON.stringify(s))
  return s
}
const writeFeed = (db: DemoFeed) => localStorage.setItem(FEED_KEY, JSON.stringify(db))
const demoAuthor = (id: string | null, me: Profile | null): PostAuthor | null =>
  !id ? null : me?.id === id ? { id, nickname: me.nickname, role: me.role } : (AUTHORS[id] ?? { id, nickname: id, role: 'player' })

function demoPost(db: DemoFeed, p: DemoFeed['posts'][number], me: Profile | null): Post {
  const rs = db.reactions.filter((r) => r.post_id === p.id)
  const counts = new Map<string, number>()
  rs.forEach((r) => counts.set(r.emoji, (counts.get(r.emoji) ?? 0) + 1))
  const { author_id, reply_id, tg_reactions, ...rest } = p
  for (const [e, n] of Object.entries(tg_reactions ?? {})) counts.set(e, (counts.get(e) ?? 0) + n)
  const replied = reply_id ? db.posts.find((x) => x.id === reply_id) : undefined
  return {
    ...rest,
    reply: reply_id
      ? replied
        ? { id: replied.id, body: replied.body.slice(0, 300), media: replied.media[0] ?? null }
        : { id: null, body: null, media: null }
      : null,
    author: demoAuthor(author_id, me),
    reactions: [...counts].map(([emoji, count]) => ({ emoji, count })).sort((a, b) => b.count - a.count),
    my_reaction: rs.find((r) => r.profile_id === me?.id)?.emoji ?? null,
    comments: db.comments.filter((c) => c.post_id === p.id).length,
    commenters: [
      ...new Map(
        db.comments
          .filter((c) => c.post_id === p.id)
          .reverse()
          .map((c): [string, Commenter] => {
            const name = c.tg?.name ?? demoAuthor(c.author_id, me)?.nickname ?? '?'
            return [name, { name, avatar: c.tg?.avatar ?? null, tg: Boolean(c.tg) }]
          }),
      ).values(),
    ].slice(0, 3),
  }
}
const demoMe = () => localStorage.getItem('dw-demo-user')

// ---------------- API ----------------

export async function loadFeed(filter: FeedFilter, before: string | null, me: Profile | null) {
  if (!supabase) {
    const db = readFeed()
    let list = db.posts
    if (filter === 'review') {
      list = list
        .filter((p) => p.status !== 'published' && (p.author_id === me?.id || (staff(me) && p.status === 'pending')))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
      return { posts: list.map((p) => demoPost(db, p, me)), pinned: null }
    }
    list = list
      .filter((p) => p.status === 'published' && (filter === 'all' || p.kind === filter))
      .filter((p) => !before || p.published_at! < before)
      .sort((a, b) => b.published_at!.localeCompare(a.published_at!))
    const pin = before ? null : db.posts.find((p) => p.pinned && p.status === 'published')
    return { posts: list.slice(0, PAGE).map((p) => demoPost(db, p, me)), pinned: pin ? demoPost(db, pin, me) : null }
  }
  const { data, error } = await supabase.rpc('feed', { p_filter: filter, p_before: before, p_limit: PAGE })
  if (error) throw fail(error)
  const res = data as { posts: Post[]; pinned: Post | null }
  return { posts: res.posts.map(norm), pinned: res.pinned && norm(res.pinned) }
}

/** старый ответ сервера отдавал комментаторов просто ником */
const norm = (p: Post): Post => ({
  ...p,
  commenters: p.commenters?.map((c) => (typeof c === 'string' ? { name: c, avatar: null, tg: false } : c)),
})

export async function getPost(id: string, me: Profile | null): Promise<Post | null> {
  if (!supabase) {
    const db = readFeed()
    const p = db.posts.find((x) => x.id === id)
    return p ? demoPost(db, p, me) : null
  }
  const { data, error } = await supabase.rpc('get_post', { p_id: id })
  if (error) throw fail(error)
  return data ? norm(data as Post) : null
}

export async function postsToReview(me: Profile | null) {
  if (!supabase) return staff(me) ? readFeed().posts.filter((p) => p.status === 'pending').length : 0
  const { data } = await supabase.rpc('posts_to_review')
  return (data as number) ?? 0
}

export async function createPost(me: Profile, kind: PostKind, body: string, files: File[], keep: string[] = []) {
  const media = [...keep, ...(await uploadAttachments(me.id, files))]
  if (!supabase) {
    const db = readFeed()
    const isStaff = staff(me)
    const now = new Date().toISOString()
    db.posts.push({
      id: `p${Date.now()}`,
      kind: isStaff ? kind : 'ad',
      status: isStaff ? 'published' : 'pending',
      body: body.trim(),
      entities: null,
      media,
      source: 'site',
      tg_url: null,
      pinned: false,
      views: 0,
      created_at: now,
      published_at: isStaff ? now : null,
      edited_at: null,
      reject_reason: null,
      author_id: me.id,
    })
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('create_post', { p_kind: kind, p_body: body, p_media: media })
  if (error) throw fail(error)
}

export async function editPost(me: Profile, id: string, body: string, keep: string[], files: File[]) {
  const media = [...keep, ...(await uploadAttachments(me.id, files))]
  if (!supabase) {
    const db = readFeed()
    const p = db.posts.find((x) => x.id === id)!
    if (p.body !== body.trim()) p.entities = null
    p.body = body.trim()
    p.media = media
    if (p.status === 'published') p.edited_at = new Date().toISOString()
    if (p.status === 'rejected' && !staff(me)) {
      p.status = 'pending'
      p.reject_reason = null
    }
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('edit_post', { p_id: id, p_body: body, p_media: media })
  if (error) throw fail(error)
}

export async function moderatePost(id: string, approve: boolean, reason?: string, body?: string) {
  if (!supabase) {
    const db = readFeed()
    const p = db.posts.find((x) => x.id === id)!
    p.status = approve ? 'published' : 'rejected'
    if (body?.trim()) p.body = body.trim()
    p.published_at = approve ? new Date().toISOString() : null
    p.reject_reason = approve ? null : reason?.trim() || null
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('moderate_post', {
    p_id: id,
    p_approve: approve,
    p_reason: reason ?? null,
    p_body: body ?? null,
  })
  if (error) throw fail(error)
}

export async function deletePost(id: string) {
  if (!supabase) {
    const db = readFeed()
    db.posts = db.posts.filter((p) => p.id !== id)
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('delete_post', { p_id: id })
  if (error) throw fail(error)
}

export async function pinPost(id: string, pin: boolean) {
  if (!supabase) {
    const db = readFeed()
    db.posts.forEach((p) => {
      if (pin && p.pinned) p.pinned = false
      if (p.id === id) p.pinned = pin
    })
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('pin_post', { p_id: id, p_pin: pin })
  if (error) throw fail(error)
}

export async function reactPost(id: string, emoji: string) {
  if (!supabase) {
    const db = readFeed()
    const me = demoMe()!
    const had = db.reactions.find((r) => r.post_id === id && r.profile_id === me)
    db.reactions = db.reactions.filter((r) => !(r.post_id === id && r.profile_id === me))
    if (had?.emoji !== emoji) db.reactions.push({ post_id: id, profile_id: me, emoji })
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('react_post', { p_id: id, p_emoji: emoji })
  if (error) throw fail(error)
}

export async function listComments(postId: string, me: Profile | null): Promise<PostComment[]> {
  if (!supabase) {
    const all = readFeed().comments.filter((c) => c.post_id === postId)
    return all.map((c) => {
      const r = c.reply_to ? all.find((x) => x.id === c.reply_to) : undefined
      return {
        id: c.id,
        body: c.body,
        created_at: c.created_at,
        author: demoAuthor(c.author_id, me),
        tg: c.tg ?? null,
        doc: c.doc ?? null,
        reply: r ? { name: r.tg?.name ?? demoAuthor(r.author_id, me)?.nickname ?? null, body: r.body, media: false, doc: r.doc?.title ?? null } : null,
      }
    })
  }
  const { data, error } = await supabase.rpc('post_comments_list', { p_post: postId })
  if (error) throw fail(error)
  return data as PostComment[]
}

export async function addComment(postId: string, body: string) {
  if (!supabase) {
    const db = readFeed()
    db.comments.push({ id: `c${Date.now()}`, post_id: postId, author_id: demoMe()!, body: body.trim(), created_at: new Date().toISOString() })
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('add_comment', { p_post: postId, p_body: body })
  if (error) throw fail(error)
}

export async function deleteComment(id: string) {
  if (!supabase) {
    const db = readFeed()
    db.comments = db.comments.filter((c) => c.id !== id)
    writeFeed(db)
    return
  }
  const { error } = await supabase.rpc('delete_comment', { p_id: id })
  if (error) throw fail(error)
}

// Просмотры: каждый пост считается один раз на устройство, отправляем пачкой
const SEEN_KEY = 'dw-seen-posts'
let queue: string[] = []
let timer: ReturnType<typeof setTimeout> | null = null
export function markViewed(id: string) {
  const seen = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'))
  if (seen.has(id) || queue.includes(id)) return
  queue.push(id)
  if (timer) return
  timer = setTimeout(async () => {
    const ids = queue
    queue = []
    timer = null
    const all = new Set<string>(JSON.parse(localStorage.getItem(SEEN_KEY) ?? '[]'))
    ids.forEach((i) => all.add(i))
    localStorage.setItem(SEEN_KEY, JSON.stringify([...all].slice(-2000)))
    if (!supabase) {
      const db = readFeed()
      db.posts.forEach((p) => ids.includes(p.id) && (p.views += 1))
      writeFeed(db)
      return
    }
    await supabase.rpc('view_posts', { p_ids: ids })
  }, 1500)
}
