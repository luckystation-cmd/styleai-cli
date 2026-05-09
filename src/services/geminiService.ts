import { GoogleGenAI } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "AIzaSyDLKIGMIkYVmqr1H1bEnWIraVUDLQDsWFY" });

export interface ExtractionResult {
  markdown: string;
  tailwind: string;
  cssVariables: string;
  screenshot?: string;
  tokens: {
    colors: string[];
    fonts: string[];
  };
}

export interface SynthesisResult {
  code: string;
  explanation: string;
  componentName: string;
}

export async function synthesizeUI(
  extraction: ExtractionResult,
  url: string
): Promise<SynthesisResult> {
  const parts: any[] = [
    {
      text: `
        As a Senior Frontend Engineer / Neural Architect, your task is to PERFORM A HIGH-FIDELITY VISUAL REBUILD of "${url}".
        
        You will receive both the technical design system tokens and a visual reference (screenshot).
        
        OBJECTIVE:
        Generate a complete, production-ready React component that is a "Digital Twin" or "Neural Clone" of the provided layout. 
        
        CRITICAL CONTENT STRATEGY & COMPLETENESS:
        1. COMPLETENESS (NO SHORTCUTS): You MUST generate the ENTIRE PAGE structure—Header, Hero, all Content Sections, sidebars, and the Footer. Do NOT cut corners. Do NOT use comments like "/* Add more items here */" or "/* Footer goes here */". Generate the complete code.
        2. NO EMPTY SHELLS: Never return a layout with "Placeholder text" or empty boxes. Populate every component with realistic text and images.
        3. SMART INFERENCE: Analyze the URL and metadata. If it's an e-commerce site, populate it with realistic products, categories, and prices. Generate enough mock data arrays (e.g., 6-8 items) to make the layout look full and complete.
        4. BRAND & LOCALIZATION: Match the copywriting style. If the site is Thai, ensure the generated content is in THAI.
        5. USABLE LINKS & INTERACTIVITY: Navigation menus, buttons, and footer links MUST have proper hover states and realistic labels. Use href="#" anchors or state-based tab switching to make the page feel alive and interactive.

        TECHNICAL REQUIREMENTS:
        1. STRUCTURAL ACCURACY: Replicate the layout, navigation, hero sections, and content density exactly as seen in the screenshot.
        2. VISUAL FIDELITY: Use the extracted Tailwind config (${extraction.tailwind}) and CSS variables (${extraction.cssVariables}) to match colors, typography, and spacing perfectly.
        3. INTERACTIVE DEPTH: Add smooth transitions using "framer-motion" (motion/react) that feel premium and modern.
        
        DESIGN SYSTEM SPECIFICATION:
        ### DOCUMENTATION
        ${extraction.markdown}

        GUIDELINES:
        - Use React with functional components.
        - Use Tailwind CSS utility classes exclusively.
        - Use "lucide-react" for icons.
        - Use "motion/react" for all animations.
        - The code MUST be self-contained and ready to render.
        - For images, use high-quality Unsplash URLs (e.g., https://images.unsplash.com/photo-...) or placeholder patterns that match the site's vertical.

        Return a JSON object:
        {
          "code": "The complete, polished React component code.",
          "explanation": "A summary of how you achieved the visual rebuild from the screenshot and tokens.",
          "componentName": "Suggested name (e.g., VisualRebuildHero)"
        }
      `
    }
  ];

  if (extraction.screenshot) {
    parts.push({
      inlineData: {
        mimeType: "image/webp",
        data: extraction.screenshot.replace(/^data:image\/\w+;base64,/, '')
      }
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: { parts },
    config: {
      responseMimeType: "application/json"
    }
  });

  if (!response.text) throw new Error("Synthesis failed: No response from AI engine");

  try {
    const text = response.text.trim();
    // Use a safer JSON parser if possible, but for now just standard
    return JSON.parse(text.startsWith('```json') ? text.replace(/^```json\n?|\n?```$/g, '') : text);
  } catch (e) {
    console.error("JSON Parse Error:", e, response.text);
    const match = response.text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("Failed to parse synthesized UI JSON: " + (e as Error).message);
  }
}

export async function extractDesignSystem(
  url: string,
  designData: any,
  screenshot: string | null,
  skill: string
): Promise<ExtractionResult> {
  // Prepare multimodal parts
  const parts: any[] = [
    {
      text: `
        As a lead Design Systems Engineer, perform a high-fidelity architectural extraction of "${url}".
        Refinement Analysis Level: ${skill}

        OBJECTIVE: Deconstruct the digital interface into a structured, production-ready Design System. 
        Analyze the provided URL, Metadata (Title, Description), and structural data to identify the brand's identity and industry vertical.
        
        ${skill === 'rebuild' ? "CRITICAL: This is a VISUAL REBUILD TASK. Focus intensely on layout hierarchy, component positioning, content density, and exact visual proportions from the screenshot." : ""}

        CONTEXT DATA (Raw styles & structure):
        ${JSON.stringify(designData, null, 2)}

        CRITICAL OUTPUT REQUIREMENTS:
        Return a JSON object with the following schema:
        {
          "markdown": "A comprehensive, technical DESIGN.md. 
            - Use '# [Project Name] // Neural Specification' for H1. 
            - BRANDING Section: Detail the industry vertical and content strategy (e.g., 'E-commerce tech retailer focusing on clean product grids').
            - NAVIGATION Section: List the identified menu items and call-to-actions.
            - Typography (Stacks & Scales), Color Systems (Semantic & Raw), Spacing (Grid & Density), and Component Anatomy (Buttons, Inputs, Cards).
            - Use '{{SCREENSHOT_URL}}' as a placeholder for the visual reference.",
          "tailwind": "A complete, valid tailwind.config.ts javascript object content. 
            - MUST use 'export default { ... }' format.
            - Provide a detailed 'theme' object including 'extend' for identifying brand colors, fontFamilies, and spacing increments found in the source.
            - Ensure all HEX codes are preserved correctly.",
          "cssVariables": "A :root CSS block containing all tokens as variables. 
            - Organize by category (Colors, Typography, Spacing).
            - Use logical naming: --brand-primary, --brand-secondary, --font-main, --radius-sm, etc.",
          "tokens": {
            "colors": ["list of primary #hex codes identified"],
            "fonts": ["list of font families identified"]
          }
        }

        TONE: Authoritative, structural, and precise. Maximize information density.
      `
    }
  ];

  if (screenshot) {
    parts.push({
      inlineData: {
        mimeType: "image/webp",
        data: screenshot.replace(/^data:image\/\w+;base64,/, '')
      }
    });
  }

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: { parts },
    config: {
      responseMimeType: "application/json"
    }
  });

  if (!response.text) {
    throw new Error("No response from extraction engine");
  }

  let result: ExtractionResult;
  try {
    const text = response.text.trim();
    const cleanJson = text.startsWith('```json') ? text.replace(/^```json\n?|\n?```$/g, '') : text;
    result = JSON.parse(cleanJson);
  } catch (e) {
    console.error("Extraction Parse Error:", e, response.text);
    // Fallback if AI wraps JSON in markdown blocks
    const match = response.text.match(/\{[\s\S]*\}/);
    if (match) {
      result = JSON.parse(match[0]);
    } else {
      throw new Error("Failed to parse AI response as JSON: " + (e as Error).message);
    }
  }

  // Handle screenshot placeholder
  if (screenshot && result.markdown) {
    result.markdown = result.markdown.replace(/\{\{SCREENSHOT_URL\}\}/g, screenshot);
  }
  
  if (screenshot) {
    result.screenshot = screenshot;
  }

  return result;
}
