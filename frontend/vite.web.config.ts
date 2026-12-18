import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
export default defineConfig({plugins:[react(),tailwindcss()],base:process.env.WEB_BASE||'/brilliant-tracker/',publicDir:'public-web',define:{'import.meta.env.VITE_PUBLIC_WEB':JSON.stringify('true')},build:{outDir:'dist-web'},server:{host:'127.0.0.1',port:5174,strictPort:true},preview:{host:'127.0.0.1',port:4174,strictPort:true}})
