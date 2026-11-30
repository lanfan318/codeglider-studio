import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Three build targets from one codebase (all with a relative base, so they work on GitHub Pages, Vercel and file://):
 * - web (default):    `vite build`                  -> dist/            Live URL (EN + Atelier + Royal OOP)
 * - single:           `vite build --mode single`    -> dist-single/     one offline HTML file, judge defaults
 * - classroom:        `vite build --mode classroom` -> dist-classroom/  one offline HTML file, 中文 + Monument + Ladder 1
 * `SINGLEFILE=1` forces the single-file plugin; `CLASSROOM_DEFAULT=1` switches any target to the classroom defaults.
 */
export default defineConfig(({ mode }) => {
  const demoBuild = mode === 'demo';
  const classroomBuild = mode === 'classroom' || demoBuild;
  const single = classroomBuild || mode === 'single' || process.env.SINGLEFILE === '1';
  const classroomDefault = classroomBuild || process.env.CLASSROOM_DEFAULT === '1';
  const outDir = demoBuild ? 'dist-demo' : classroomBuild ? 'dist-classroom' : single ? 'dist-single' : 'dist';
  return {
    base: './',
    define: {
      __BUILD_TARGET__: JSON.stringify(demoBuild ? 'demo' : classroomBuild ? 'classroom' : single ? 'single' : 'web'),
      __CLASSROOM_DEFAULT__: JSON.stringify(classroomDefault),
    },
    plugins: single ? [viteSingleFile({ removeViteModuleLoader: true })] : [],
    build: {
      outDir,
      emptyOutDir: true,
      target: 'es2020',
      sourcemap: !single,
      chunkSizeWarningLimit: 2500,
    },
  };
});
