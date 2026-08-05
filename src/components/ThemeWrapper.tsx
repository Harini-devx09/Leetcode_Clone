'use client';

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { useGameState } from '@/src/lib/gameState';

export default function ThemeWrapper({ children }: { children: React.ReactNode }) {
  const { theme } = useGameState();
  const [mounted, setMounted] = useState(false);
  
  useEffect(() => {
    setMounted(true);
  }, []);

  // Fallback to default theme until client hydration is complete
  const currentTheme = mounted ? theme : 'theme-dark';
  
  return (
    <body suppressHydrationWarning className={`${currentTheme} min-h-screen bg-bg-base text-text-main transition-colors duration-300 antialiased relative overflow-x-hidden`}>
      <div className="flex flex-col min-h-screen">
        {children}
      </div>
    </body>
  );
}
