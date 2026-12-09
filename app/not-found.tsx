import SiteHeader from "@/components/SiteHeader";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <div className="card-screen">
        <div className="card">
          <h1 className="title">Not found</h1>
          <p>There is nothing at this address.</p>
          <a className="primary as-button" href="/">Today&apos;s puzzle</a>
          <a className="quiet-link" href="/puzzles">All puzzles</a>
        </div>
      </div>
    </>
  );
}
