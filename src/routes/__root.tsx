// src/routes/__root.tsx
import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import type { useAuthStore } from '@/store/authStore';

interface RouterContext {
  auth: ReturnType<typeof useAuthStore.getState> | undefined;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootComponent,
  // Without this, one uncaught render error (for example in the voice interview) leaves a blank page.
  errorComponent: RootError,
});

function RootComponent() {
  return <Outlet />;
}

function RootError({ error }: { error: unknown }) {
  if (import.meta.env.DEV) console.error(error);
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-xl font-semibold text-navy">Something went wrong on this page.</h1>
      <p className="text-sm text-gray-500 max-w-md">
        Reload the page to continue. If it keeps happening, check your microphone and internet connection, then try again.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="rounded-md bg-navy px-4 py-2 text-sm font-medium text-white"
      >
        Reload page
      </button>
    </div>
  );
}
