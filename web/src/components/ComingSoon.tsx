import type { ReactNode } from 'react'

interface Props {
  icon: string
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
        <span className="page-title__icon">{icon}</span> {title}
      </h1>
      <p className="lead">{description}</p>
      <div className="panel coming-soon">
        <div className="badge badge--soon">В разработке</div>
        <h3 className="pixel">Что здесь будет</h3>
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
