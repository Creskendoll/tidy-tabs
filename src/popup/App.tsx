export default function App() {
  return (
    <main className="w-[340px] bg-base-100 p-4 text-base-content">
      <h1 className="mb-4 text-xl font-bold">Tidy Tabs</h1>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => chrome.runtime.openOptionsPage()}
      >
        Advanced Settings
      </button>
    </main>
  );
}
