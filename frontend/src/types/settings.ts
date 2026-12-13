export interface UserProfile {
  id: number
  username: string
  email: string
  first_name: string
  last_name: string
  phone: string
  bio: string
  profile_picture: string | null
  profile_picture_url: string | null
}

export interface PasswordChange {
  current_password: string
  new_password1: string
  new_password2: string
}
