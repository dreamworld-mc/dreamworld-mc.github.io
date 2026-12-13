import { Link } from 'react-router-dom'

export const NotFound = () => (
  <div className="container page center">
    <h1 className="page-title display">404</h1>
    <p className="lead">Похоже, этот чанк ещё не сгенерирован.</p>
    <Link to="/" className="btn btn--primary">
      На главную
    </Link>
  </div>
)
