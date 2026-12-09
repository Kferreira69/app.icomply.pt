'use client';

// The page could not be fetched (too many requests or a temporary fault): say so and how to get the data back.
export function LoadProblem({ title, text, retry }: { title: string; text: string; retry: string }) {
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-6">
      <div className="text-center max-w-md" role="alert">
        <h1 className="text-xl font-semibold text-gray-700 mb-2">{title}</h1>
        <p className="text-gray-500 text-sm mb-5">{text}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-medium hover:bg-blue-700"
        >
          {retry}
        </button>
      </div>
    </div>
  );
}
