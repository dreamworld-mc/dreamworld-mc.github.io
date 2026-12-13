import { ComingSoon } from '../../components/ComingSoon'

export const NetherMap = () => (
  <ComingSoon
    icon="flame"
    title="Карта Ада"
    description="Дороги Ада в виде схемы метро"
    features={['Ветки и станции', 'Координаты в Аду и в обычном мире', 'Поиск маршрута']}
  />
)

export const Bank = () => (
  <ComingSoon
    icon="coin"
    title="Банк"
    description="Счёт в АР и переводы игрокам"
    features={['Баланс и история', 'Переводы с комментарием', 'Пополнение в игре']}
  />
)

export const Messenger = () => (
  <ComingSoon
    icon="chat"
    title="Мессенджер"
    description="Переписка с игроками прямо на сайте"
    features={['Личные сообщения', 'Чаты городов', 'Уведомления']}
  />
)

export const Stats = () => (
  <ComingSoon
    icon="chart"
    title="Статистика"
    description="Твои достижения и топы игроков"
    features={['Время в игре', 'Рейтинги', 'Онлайн сервера']}
  />
)
