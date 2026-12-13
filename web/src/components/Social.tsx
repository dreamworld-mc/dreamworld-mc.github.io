import { SITE } from '../config'
import { Icon } from './Icon'

// Кнопки-ссылки на Discord и Telegram
export function SocialLinks({ big }: { big?: boolean }) {
  const items = [
    { href: SITE.links.discord, icon: 'discord' as const, label: 'Discord', brand: '#5865F2', sub: 'Общение, голосовые и ивенты' },
    { href: SITE.links.telegram, icon: 'telegram' as const, label: 'Telegram', brand: '#26A5E4', sub: 'Новости и анонсы сервера' },
  ].filter((i) => i.href)
  return (
    <>
      {items.map((i) => (
        <a
          key={i.label}
          href={i.href}
          target="_blank"
          rel="noreferrer"
          className={big ? 'social-card' : 'icon-btn'}
          aria-label={i.label}
          title={i.label}
          style={{ '--brand': i.brand } as React.CSSProperties}
        >
          <Icon name={i.icon} size={big ? 27 : 18} />
          {big && (
            <span className="social-card__text">
              <b>{i.label}</b>
              <small>{i.sub}</small>
            </span>
          )}
          {big && <span className="social-card__arrow">→</span>}
        </a>
      ))}
    </>
  )
}
