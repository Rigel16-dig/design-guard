import { Page } from 'playwright';
import { GoogleGenAI } from '@google/genai';
import sharp from 'sharp';
import { analyzeImages, AnalysisMetrics } from './image-analysis';

export interface ViewportAnalysisResult {
  viewport: {
    name: string;
    width: number;
    height: number;
  };
  differences: Array<{
    element: string;
    propriete: string;
    attendu: string;
    actuel: string;
    impact: string;
    coordinates?: {
      x: number;
      y: number;
      width: number;
      height: number;
    };
  }>;
  annotatedImage: string | null;
  metrics: AnalysisMetrics;
}

interface AnalyzeViewportOptions {
  page: Page;
  url: string;
  figmaFileId: string;
  figmaNodeId: string;
  viewportName: string;
  viewportWidth: number;
  viewportHeight: number;
  ai: GoogleGenAI;
  figmaToken: string;
}

/**
 * Analyse complète d'un viewport (capture + comparaison + IA + annotation)
 */
export async function analyzeViewport(
  options: AnalyzeViewportOptions
): Promise<ViewportAnalysisResult> {
  const { page, url, figmaFileId, figmaNodeId, viewportName, viewportWidth, viewportHeight, ai, figmaToken } = options;

  console.log(`📱 [${viewportName}] Début de l'analyse...`);

  // 1. Configurer le viewport
  await page.setViewportSize({ width: viewportWidth, height: viewportHeight });
  console.log(`   📏 Viewport: ${viewportWidth}x${viewportHeight}px`);

  // 2. Naviguer et capturer
  console.log(`   ⏳ Navigation vers ${url}...`);
  await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
  
  const localScreenshotBuffer = await page.screenshot({ fullPage: true });
  const localImageBase64 = localScreenshotBuffer.toString('base64');
  console.log(`   ✅ Capture réussie`);

  // 3. Récupérer l'image Figma
  console.log(`   🎨 Récupération de l'image Figma...`);
  const safeNodeId = figmaNodeId.replace('-', ':');
  
  const figmaRes = await fetch(`https://api.figma.com/v1/images/${figmaFileId}?ids=${safeNodeId}`, {
    headers: { 'X-Figma-Token': figmaToken }
  });
  const figmaData = await figmaRes.json();

  if (figmaData.err) {
    throw new Error(`Figma a refusé (Erreur: ${figmaData.err})`);
  }

  const figmaImageUrl = figmaData.images[safeNodeId];
  if (!figmaImageUrl) {
    throw new Error(`L'image n'existe pas pour le Node ID : ${safeNodeId}`);
  }

  const figmaImageRes = await fetch(figmaImageUrl);
  const figmaImageArrayBuffer = await figmaImageRes.arrayBuffer();
  const figmaImageBuffer = Buffer.from(figmaImageArrayBuffer);
  const figmaImageBase64 = figmaImageBuffer.toString('base64');
  console.log(`   ✅ Image Figma récupérée`);

  // 4. Analyse algorithmique
  console.log(`   🔬 Analyse algorithmique...`);
  const algorithmicMetrics = await analyzeImages(figmaImageBuffer, localScreenshotBuffer);
  console.log(`   📊 Score: ${algorithmicMetrics.overallScore}%`);

  // 5. Analyse IA
  console.log(`   🤖 Analyse IA (Gemini)...`);
  const prompt = `Tu es un Lead Web Designer ultra pointilleux et expert en CSS. 
    Compare pixel par pixel l'image 1 (Maquette Figma ${viewportName}) et l'image 2 (Code local ${viewportName}).
    
    Pour chaque différence détectée, analyse en profondeur :
    - Espacements (margin, padding) : mesure visuelle approximative en pixels
    - Couleurs : décris les tons (ex: bleu foncé, gris clair) et si possible estime le code hex
    - Typographie : taille de police (small/medium/large + estimation px), graisse (normal/bold), hauteur de ligne
    - Bordures : épaisseur, style, couleurs
    - Ombres : présence/absence, intensité
    - Alignements : centré, gauche, droite, justifié
    - Tailles d'éléments : largeur, hauteur si divergence visible
    
    IMPORTANT : Pour localiser visuellement chaque problème, fournis les coordonnées EN POURCENTAGE (0-100) de la zone problématique sur l'image 2 (Code local).
    
    Renvoie uniquement un objet JSON valide respectant exactement cette structure, sans aucun texte autour :
    {
      "differences": [
        {
          "element": "Titre principal",
          "propriete": "margin-top",
          "attendu": "~40px (Figma)",
          "actuel": "~16px (Code)",
          "impact": "Le titre est collé au bord supérieur",
          "coordinates": {
            "x": 10,
            "y": 5,
            "width": 80,
            "height": 8
          }
        }
      ]
    }
    
    Note : Les coordonnées sont en % de l'image (x=0 est à gauche, y=0 est en haut, 100 est à droite/en bas).`;

  const response = await ai.models.generateContent({
    model: 'gemini-2.5-flash',
    contents: [
      prompt,
      { inlineData: { data: figmaImageBase64, mimeType: "image/png" } },
      { inlineData: { data: localImageBase64, mimeType: "image/png" } }
    ],
    config: {
      responseMimeType: "application/json",
    }
  });

  const responseText = response.text;
  if (!responseText) {
    throw new Error("Gemini n'a renvoyé aucune réponse");
  }
  const aiAnalysis = JSON.parse(responseText);
  console.log(`   ✅ IA: ${aiAnalysis.differences.length} différences détectées`);

  // 6. Annotation de l'image
  let annotatedImageBase64 = null;
  
  if (aiAnalysis.differences && aiAnalysis.differences.length > 0) {
    console.log(`   🎨 Annotation de l'image...`);
    const image = sharp(localScreenshotBuffer);
    const metadata = await image.metadata();
    const imgWidth = metadata.width || 1;
    const imgHeight = metadata.height || 1;

    interface DiffWithCoords {
      coordinates?: { x: number; y: number; width: number; height: number };
    }
    const svgRectangles = aiAnalysis.differences
      .filter((diff: DiffWithCoords) => diff.coordinates)
      .map((diff: DiffWithCoords, index: number) => {
        const coords = diff.coordinates!;
        const x = Math.round((coords.x / 100) * imgWidth);
        const y = Math.round((coords.y / 100) * imgHeight);
        const width = Math.round((coords.width / 100) * imgWidth);
        const height = Math.round((coords.height / 100) * imgHeight);
        
        const numberSize = 30;
        const numberX = x + 5;
        const numberY = y + numberSize;
        
        return `
          <rect x="${x}" y="${y}" width="${width}" height="${height}" 
                fill="none" stroke="rgba(239, 68, 68, 0.9)" stroke-width="3" rx="4"/>
          <circle cx="${numberX + 15}" cy="${numberY - 10}" r="18" 
                  fill="rgba(220, 38, 38, 0.95)" stroke="white" stroke-width="2"/>
          <text x="${numberX + 15}" y="${numberY - 4}" 
                font-family="Arial, sans-serif" font-size="16" font-weight="bold"
                fill="white" text-anchor="middle">${index + 1}</text>
        `;
      })
      .join('');

    const svgOverlay = `
      <svg width="${imgWidth}" height="${imgHeight}">
        ${svgRectangles}
      </svg>
    `;

    const annotatedBuffer = await image
      .composite([{
        input: Buffer.from(svgOverlay),
        top: 0,
        left: 0
      }])
      .png()
      .toBuffer();

    annotatedImageBase64 = annotatedBuffer.toString('base64');
    console.log(`   ✅ Image annotée`);
  }

  console.log(`✅ [${viewportName}] Analyse terminée !`);

  return {
    viewport: {
      name: viewportName,
      width: viewportWidth,
      height: viewportHeight
    },
    differences: aiAnalysis.differences,
    annotatedImage: annotatedImageBase64,
    metrics: algorithmicMetrics
  };
}
