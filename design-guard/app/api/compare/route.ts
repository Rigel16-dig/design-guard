import { NextResponse } from 'next/server';
import { chromium } from 'playwright';
import { GoogleGenAI } from '@google/genai';
import { analyzeViewport, ViewportAnalysisResult } from '@/lib/viewport-analysis';

// Nouvelle initialisation :
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY as string });

export async function POST(req: Request) {
  try {
    const { localUrl, figmaFileId, figmaNodeIdDesktop, figmaNodeIdMobile } = await req.json();
    console.log("\n========================================");
    console.log("🚀 NOUVELLE ANALYSE LANCÉE !");
    console.log("📥 Données :", { localUrl, figmaFileId, figmaNodeIdDesktop, figmaNodeIdMobile });

    // 0. VERIFICATION DES CLES SECRETES
    console.log("🔑 Vérification des variables d'environnement :");
    console.log("   - Clé Figma présente ?", !!process.env.FIGMA_PERSONAL_ACCESS_TOKEN);
    console.log("   - Clé Gemini présente ?", !!process.env.GEMINI_API_KEY);

    // Lancer le navigateur une seule fois
    console.log("🌐 Lancement de Playwright...");
    const browser = await chromium.launch();
    const page = await browser.newPage();

    const results: {
      desktop: ViewportAnalysisResult | null;
      mobile: ViewportAnalysisResult | null;
    } = {
      desktop: null,
      mobile: null
    };

    try {
      // Analyse DESKTOP (toujours)
      console.log("\n📊 === ANALYSE DESKTOP ===");
      results.desktop = await analyzeViewport({
        page,
        url: localUrl,
        figmaFileId,
        figmaNodeId: figmaNodeIdDesktop,
        viewportName: 'Desktop',
        viewportWidth: 1920,
        viewportHeight: 1080,
        ai,
        figmaToken: process.env.FIGMA_PERSONAL_ACCESS_TOKEN as string
      });

      // Analyse MOBILE (si fourni)
      if (figmaNodeIdMobile) {
        console.log("\n📱 === ANALYSE MOBILE ===");
        results.mobile = await analyzeViewport({
          page,
          url: localUrl,
          figmaFileId,
          figmaNodeId: figmaNodeIdMobile,
          viewportName: 'Mobile',
          viewportWidth: 375,
          viewportHeight: 667,
          ai,
          figmaToken: process.env.FIGMA_PERSONAL_ACCESS_TOKEN as string
        });
      }

    } finally {
      await browser.close();
    }

    console.log("========================================\n");

    return NextResponse.json(results);

  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    console.error("❌ CRASH DU SERVEUR :", errorMessage);
    return NextResponse.json({ error: errorMessage || "Erreur inconnue dans le terminal" }, { status: 500 });
  }
}
