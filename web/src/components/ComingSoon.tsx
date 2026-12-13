import type { ReactNode } from 'react'
import { Icon, type IconName } from './Icon'

interface Props {
  icon: IconName
  title: string
  description: string
  features: string[]
  children?: ReactNode
}

// Заглушка для разделов, которые будем делать следующими
export function ComingSoon({ icon, title, description, features, children }: Props) {
  return (
    <div className="container page">
      <h1 className="page-title display">
        <Icon name={icon} size={28} className="page-title__icon" /> {title}
      </h1>
      <p className="lead">{description}</p>
      <div className="panel coming-soon">
        <div className="badge badge--soon">В разработке</div>
        <h3>Что здесь будет</h3>
        <ul className="checklist">
          {features.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        {children}
      </div>
    </div>
  )
}
