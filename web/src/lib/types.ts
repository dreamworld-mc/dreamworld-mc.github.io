export type Role = 'player' | 'moderator' | 'admin'

export interface Profile {
  id: string
  nickname: string
  role: Role
  minecraft_uuid: string | null
  linked_at: string | null
  created_at: string
}

export type NewsTag = 'update' | 'event' | 'important' | 'misc'

export interface NewsPost {
  id: string
  title: string
  body: string
  tag: NewsTag
  pinned: boolean
  created_at: string
  author?: { nickname: string } | null
}
