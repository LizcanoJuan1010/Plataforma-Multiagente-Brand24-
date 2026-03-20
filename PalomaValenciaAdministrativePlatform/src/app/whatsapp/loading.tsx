export default function WhatsAppLoading() {
  return (
    <div className="max-w-6xl mx-auto space-y-8 animate-pulse">
      <div className="space-y-2">
        <div className="h-8 w-48 bg-gray-200/60 dark:bg-[#1c2a47] rounded-xl" />
        <div className="h-4 w-72 bg-gray-200/60 dark:bg-[#1c2a47] rounded-lg" />
      </div>
      <div className="h-48 w-full max-w-md bg-gray-200/60 dark:bg-[#1c2a47] rounded-3xl" />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-32 bg-gray-200/60 dark:bg-[#1c2a47] rounded-3xl" />
        ))}
      </div>
    </div>
  );
}
