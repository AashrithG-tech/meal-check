import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { visualizer } from 'rollup-plugin-visualizer'

export default defineConfig(({ mode }) => ({

    plugins: [

        react(),

        tailwindcss(),

        ...(mode === 'analyze'
            ? [
                visualizer({
                    filename: 'bundle-stats.html',
                    template: 'treemap',
                    gzipSize: true,
                    brotliSize: true,
                    open: false,
                }),
            ]
            : []),

    ],

}))