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
  // оформление профиля
  cover?: string | null
  accent?: string | null
  status_text?: string | null
  city?: string | null
  clan?: string | null
  badges?: string[]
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
