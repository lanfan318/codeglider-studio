/// <reference types="vite/client" />

/** Injected by vite.config.ts: 'web' for dist/, 'single' for dist-single/, 'classroom' for dist-classroom/. */
declare const __BUILD_TARGET__: 'web' | 'single' | 'classroom' | 'demo';
/** True for the classroom build or when built with CLASSROOM_DEFAULT=1: defaults to 中文 + Monument + Ladder 1. */
declare const __CLASSROOM_DEFAULT__: boolean;
declare const __OPENING_FILM__: string;
declare const __FINALE_FILM__: string;
