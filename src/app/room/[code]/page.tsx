'use client';

import React, { use } from 'react';
import { Loader2 } from 'lucide-react';
import { AmbientBackdrop } from '@/components/AmbientBackdrop';
import { AuthCard } from '@/components/AuthModal';
import { useAuth } from '@/components/AuthProvider';
import { RoomPlayerView } from '@/components/RoomPlayerView';

export default function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = use(params);
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="relative flex min-h-screen items-center justify-center">
        <AmbientBackdrop roomStage seed={code} />
        <Loader2 className="h-7 w-7 animate-spin text-[var(--accent)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="relative flex min-h-screen items-center justify-center p-4">
        <AmbientBackdrop roomStage seed={code} />
        <AuthCard initialMode="register" />
      </div>
    );
  }

  return <RoomPlayerView code={code} />;
}
