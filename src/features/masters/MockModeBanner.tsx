export function MockModeBanner() {
  if (!import.meta.env.DEV || import.meta.env.VITE_USE_MOCK_API !== "true") {
    return null;
  }
  return (
    <div className="notice-box" role="status">
      Development mock data is enabled. Changes are not sent to the server.
    </div>
  );
}
