import { Link } from "react-router-dom";
import "./Header.css";

export default function Header() {
  return (
    <header className="site-header">
      <Link to="/" className="site-header-brand">
        <span className="site-header-mark" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        Marginal Data
      </Link>
    </header>
  );
}
