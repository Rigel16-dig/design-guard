import sharp from 'sharp';
import pixelmatch from 'pixelmatch';

export interface AnalysisMetrics {
  pixelDifferencePercentage: number;
  dimensionMatch: boolean;
  colorSimilarity: number;
  structuralScore: number;
  overallScore: number;
  details: {
    figmaSize: { width: number; height: number };
    localSize: { width: number; height: number };
    totalPixelsDifferent: number;
    totalPixels: number;
    dominantColorsFigma: Array<{ color: string; percentage: number }>;
    dominantColorsLocal: Array<{ color: string; percentage: number }>;
  };
}

/**
 * Analyse algorithmique complète de deux images
 * Compare pixel par pixel, dimensions, couleurs dominantes
 */
export async function analyzeImages(
  figmaBuffer: Buffer,
  localBuffer: Buffer
): Promise<AnalysisMetrics> {
  
  // 1. Récupérer les métadonnées
  const figmaImage = sharp(figmaBuffer);
  const localImage = sharp(localBuffer);
  
  const figmaMeta = await figmaImage.metadata();
  const localMeta = await localImage.metadata();
  
  const figmaWidth = figmaMeta.width || 0;
  const figmaHeight = figmaMeta.height || 0;
  const localWidth = localMeta.width || 0;
  const localHeight = localMeta.height || 0;

  // 2. Vérifier si les dimensions correspondent
  const dimensionMatch = figmaWidth === localWidth && figmaHeight === localHeight;
  
  // 3. Redimensionner pour comparaison (on prend la plus petite taille)
  const targetWidth = Math.min(figmaWidth, localWidth);
  const targetHeight = Math.min(figmaHeight, localHeight);
  
  // S'assurer qu'on a des dimensions valides
  if (targetWidth === 0 || targetHeight === 0) {
    throw new Error("Les dimensions des images sont invalides");
  }
  
  // Redimensionner les deux images à la même taille ET s'assurer qu'elles sont en RGBA
  const figmaResized = await sharp(figmaBuffer)
    .resize(targetWidth, targetHeight, { fit: 'fill' })
    .ensureAlpha() // Force RGBA (4 canaux)
    .raw()
    .toBuffer();
    
  const localResized = await sharp(localBuffer)
    .resize(targetWidth, targetHeight, { fit: 'fill' })
    .ensureAlpha() // Force RGBA (4 canaux)
    .raw()
    .toBuffer();

  // 4. Comparaison pixel par pixel avec pixelmatch
  const diff = Buffer.alloc(targetWidth * targetHeight * 4);
  
  const pixelsDifferent = pixelmatch(
    figmaResized,
    localResized,
    diff,
    targetWidth,
    targetHeight,
    { threshold: 0.1 } // Sensibilité : 0.1 = très sensible aux différences
  );

  const totalPixels = targetWidth * targetHeight;
  const pixelDifferencePercentage = (pixelsDifferent / totalPixels) * 100;

  // 5. Analyse des couleurs dominantes
  const dominantColorsFigma = await extractDominantColors(figmaBuffer);
  const dominantColorsLocal = await extractDominantColors(localBuffer);
  
  // Calculer la similarité des couleurs (0-100)
  const colorSimilarity = calculateColorSimilarity(dominantColorsFigma, dominantColorsLocal);

  // 6. Score structurel basé sur les dimensions
  let structuralScore = 100;
  if (!dimensionMatch) {
    const widthDiff = Math.abs(figmaWidth - localWidth) / Math.max(figmaWidth, localWidth);
    const heightDiff = Math.abs(figmaHeight - localHeight) / Math.max(figmaHeight, localHeight);
    structuralScore = Math.max(0, 100 - (widthDiff + heightDiff) * 100);
  }

  // 7. Score global (moyenne pondérée)
  const overallScore = Math.round(
    (100 - pixelDifferencePercentage) * 0.5 +  // 50% poids sur les pixels
    colorSimilarity * 0.3 +                     // 30% poids sur les couleurs
    structuralScore * 0.2                       // 20% poids sur la structure
  );

  return {
    pixelDifferencePercentage: Math.round(pixelDifferencePercentage * 100) / 100,
    dimensionMatch,
    colorSimilarity: Math.round(colorSimilarity),
    structuralScore: Math.round(structuralScore),
    overallScore,
    details: {
      figmaSize: { width: figmaWidth, height: figmaHeight },
      localSize: { width: localWidth, height: localHeight },
      totalPixelsDifferent: pixelsDifferent,
      totalPixels,
      dominantColorsFigma,
      dominantColorsLocal
    }
  };
}

/**
 * Extrait les couleurs dominantes d'une image
 */
async function extractDominantColors(
  buffer: Buffer
): Promise<Array<{ color: string; percentage: number }>> {
  // Réduire l'image pour l'analyse (plus rapide)
  const { data, info } = await sharp(buffer)
    .resize(100, 100, { fit: 'inside' })
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Compter les couleurs
  const colorMap = new Map<string, number>();
  const totalPixels = info.width * info.height;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    
    // Regrouper par plages de couleurs (quantification)
    const rQuant = Math.floor(r / 32) * 32;
    const gQuant = Math.floor(g / 32) * 32;
    const bQuant = Math.floor(b / 32) * 32;
    
    const color = `#${rQuant.toString(16).padStart(2, '0')}${gQuant.toString(16).padStart(2, '0')}${bQuant.toString(16).padStart(2, '0')}`;
    
    colorMap.set(color, (colorMap.get(color) || 0) + 1);
  }

  // Trier par fréquence et retourner les 5 plus dominantes
  return Array.from(colorMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([color, count]) => ({
      color,
      percentage: Math.round((count / totalPixels) * 100 * 100) / 100
    }));
}

/**
 * Calcule la similarité entre deux palettes de couleurs
 */
function calculateColorSimilarity(
  palette1: Array<{ color: string; percentage: number }>,
  palette2: Array<{ color: string; percentage: number }>
): number {
  let similarity = 0;
  
  // Pour chaque couleur de la palette 1, trouver la plus proche dans palette 2
  for (const color1 of palette1) {
    let maxMatch = 0;
    
    for (const color2 of palette2) {
      const colorMatch = compareColors(color1.color, color2.color);
      const percentageMatch = 100 - Math.abs(color1.percentage - color2.percentage);
      const totalMatch = (colorMatch + percentageMatch) / 2;
      
      maxMatch = Math.max(maxMatch, totalMatch);
    }
    
    similarity += maxMatch * (color1.percentage / 100);
  }
  
  return similarity;
}

/**
 * Compare deux couleurs hexadécimales (0-100)
 */
function compareColors(hex1: string, hex2: string): number {
  const r1 = parseInt(hex1.slice(1, 3), 16);
  const g1 = parseInt(hex1.slice(3, 5), 16);
  const b1 = parseInt(hex1.slice(5, 7), 16);
  
  const r2 = parseInt(hex2.slice(1, 3), 16);
  const g2 = parseInt(hex2.slice(3, 5), 16);
  const b2 = parseInt(hex2.slice(5, 7), 16);
  
  // Distance euclidienne dans l'espace RGB
  const distance = Math.sqrt(
    Math.pow(r1 - r2, 2) +
    Math.pow(g1 - g2, 2) +
    Math.pow(b1 - b2, 2)
  );
  
  // Normaliser (distance max = sqrt(255² * 3) ≈ 441)
  const maxDistance = 441;
  return Math.max(0, 100 - (distance / maxDistance) * 100);
}
