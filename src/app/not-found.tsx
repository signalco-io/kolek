import { Logo } from "../components/identity";

export default function NotFound() {
  return (
    <main style={{ maxWidth: 540, margin: "15vh auto", padding: 24, display: "grid", gap: 20 }}>
      <Logo />
      <small>404</small>
      <h1>Page not found</h1>
      <p>
        Check the address or open your workspace to find a project. For agent setup and MCP
        examples, see the developer guide.
      </p>
      <div className="inline">
        <a className="button primary" href="/">
          Open Kolek
        </a>
        <a className="button" href="/developers/">
          Developer guide
        </a>
      </div>
    </main>
  );
}
