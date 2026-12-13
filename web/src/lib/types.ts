export type Role = 'player' | 'moderator' | 'admin'

export type PlayerStatus = 'pending' | 'approved' | 'rejected' | 'banned'

export interface Profile {
  id: string
  nickname: string
  role: Role
  status: PlayerStatus
  ban_reason?: string | null
  bio?: string | null
  discord?: string | null
  nickname_changed_at?: string | null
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

export type ApplicationStatus = 'pending' | 'question' | 'approved' | 'rejected'

export interface Application {
  id: string
  profile_id: string
  plans: string
  about: string
  /** ссылки на скриншоты и видео */
  attachments: string[]
  status: ApplicationStatus
  reviewed_at: string | null
  player_seen_at: string
  created_at: string
  updated_at: string
  profile?: { nickname: string } | null
}

export interface ApplicationMessage {
  id: string
  application_id: string
  from_admin: boolean
  body: string
  created_at: string
}
