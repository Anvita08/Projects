# MediPrompt AI Project Brief

## Project Title
MediPrompt AI (aka FirstAid-LLM)

## Objective
Build an LLM-powered emergency first-aid assistant that delivers immediate, context-aware guidance and real-time hospital routing during medical crises.

## Problem
Current first-aid tools are too slow, too generic, and not optimized for high-stress emergency situations. Bystanders often receive conflicting or excessively detailed advice, which increases panic and delays critical care.

## Key Requirements
- Rapid emergency detection from terse, emotional, or fragmentary user input
- Evidence-based first-aid instructions with an explicit safety layer
- Real-time nearby hospital routing for ER-capable facilities
- Support for GPS location plus offline fallback when connectivity is poor
- UI designed for emergency use: large readable instructions and a compact hospital list

## Core Challenges
1. **Stress & Clarity Gap**
   - Users may type broken or urgent descriptions like “my kid isn’t breathing.” The system must infer the correct emergency instantly.

2. **Medical Hallucination Risk**
   - The LLM must not invent treatments, medications, or dosages. Output must be grounded in verified medical guidance.

3. **Multimodal Context**
   - Text-only input may miss important details. The architecture should support voice and images in future versions.

4. **Locality & Resource Awareness**
   - Advice should adapt to available resources and environment: home kit vs. remote wilderness.

## Proposed Architecture

### 1. User Interface
- **Top 60%**: bold, large-font first-aid steps and warnings
- **Bottom 40%**: scannable hospital cards with ETA, open status, and navigation
- Quick input area for emergency text
- Sample incident button for rapid demo/testing

### 2. Backend Flow
- Receive `POST /api/incident` from client
- Validate payload: `userMessage`, optional `clientLocation`, optional `cellTowerData`
- If `OPENAI_API_KEY` is configured:
  - Forward prompt to LLM with a function definition for `fetchEmergencyFacilities`
  - Let the LLM decide if a hospital search is required
  - If function call is returned, resolve it and return both advice and facilities
- If APIs are unavailable:
  - Run demo fallback mode with sample guidance and sample hospital data

### 3. Hospital Locator
- Use a Places API (Google Maps or MapmyIndia)
- Query for `type=hospital` and apply emergency-focused keywords
- Filter results for likely ER/Trauma-capable facilities and 24/7 availability
- Compute distance and ETA, then return the top 2–3 results
- Provide navigation links via `https://www.google.com/maps/dir/?api=1`

### 4. Offline / Fallback Strategy
- Attempt browser GPS first
- If GPS fails or is unavailable:
  - fall back to cached cellular tower coordinates
- Allow the system to start and render the UI even without live API keys

## LLM Integration Strategy
- Use OpenAI function calling for safe tool invocation
- Define a strict JSON schema for `fetchEmergencyFacilities`
- Keep the system prompt focused on medical emergency identification and safety
- Prioritize concise first-aid output formatted as:
  - **Do First**
  - **Do NOT Do**

## Example Emergency Scenario
**User Input:** “He’s swelling up and can’t breathe!”

**System Output:**
- Bold immediate actions for anaphylaxis
- Clear “don’t delay” warnings
- A rapid follow-up question if needed
- GPS-sourced hospital routing to the nearest ER-ready facility

## Deployment Notes
- The current sample app uses Express.js and serves a UI from `public/`
- Environment variables:
  - `OPENAI_API_KEY`
  - `GOOGLE_MAPS_API_KEY`
- The system supports demo mode when API keys are missing
- Default server fallback port is implemented to avoid `EADDRINUSE`

## Success Metrics
- Reduced time-to-action for emergency guidance
- High user confidence in instructions
- Accurate ER routing with low false positives
- Safe system behavior with no medical hallucinations

## Next Steps
1. Add real voice-to-text input
2. Add image upload support for wound/burn assessment
3. Replace demo fallback with live OpenAI + Places API calls
4. Add medical validation and auditing for generated guidance
