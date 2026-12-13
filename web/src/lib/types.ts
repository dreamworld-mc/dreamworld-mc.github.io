export type Role = 'player' | 'moderator' | 'admin'

export type PlayerStatus = 'pending' | 'approved' | 'rejected' | 'banned'

export interface Profile {
  id: string
  nickname: string
  role: Role
  status: PlayerStatus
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

export type ApplicationStatus = 'pending' | 'approved' | 'rejected'

export interface Application {
  id: string
  profile_id: string
  plans: string
  about: string
  screenshots: string[]
  status: ApplicationStatus
  review_comment: string | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
  profile?: { nickname: string } | null
}
