import { Icon, type IconName } from './Icon'

interface Props {
  icon: IconName
  title: string
  description: string
  features: string[]
}

// Заглушка для разделов, которые будем делать следующими
export function ComingSoon({ icon, title, description, features }: Props) {
  return (
    <div className="app-page soon">
      <div className="soon__icon">
        <Icon name={icon} size={45} />
      </div>
      <h1 className="display soon__title">{title}</h1>
      <p className="soon__desc">{description}</p>
      <ul className="soon__chips">
        {features.map((f) => (
          <li key={f}>{f}</li>
        ))}
      </ul>
      <span className="badge--soon">Скоро</span>
    </div>
  )
}
