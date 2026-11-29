import type { AuthoringClient } from '@inochi-agent-tools/sdk';

import { invalidArguments, semanticFailure, type McpToolResult } from './errors.js';

export interface McpSemanticTool {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  call(arguments_: unknown): Promise<McpToolResult>;
}

type UnknownRecord = Record<string, unknown>;

function record(value: unknown): UnknownRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as UnknownRecord) : null;
}

function requiredString(input: UnknownRecord, key: string): string | null {
  const value = input[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

function stringFieldSchema(description: string): Record<string, unknown> {
  return { type: 'string', minLength: 1, description };
}

function objectSchema(properties: Record<string, unknown>, required: string[]): Record<string, unknown> {
  return { type: 'object', additionalProperties: false, properties, required };
}

function tool(name: string, description: string, inputSchema: Record<string, unknown>, handler: (input: UnknownRecord) => Promise<unknown>, validate: (input: UnknownRecord) => string | null): McpSemanticTool {
  return { name, description, inputSchema, async call(arguments_: unknown): Promise<McpToolResult> {
    const input = record(arguments_);
    if (!input) return invalidArguments(`${name} arguments must be an object`);
    const validationError = validate(input);
    if (validationError) return invalidArguments(validationError);
    try { return { ok: true, result: await handler(input) }; } catch (error) { return semanticFailure(error); }
  } };
}

export function createMcpToolRegistry(client: AuthoringClient): McpSemanticTool[] {
  const inputOnlySchema = objectSchema({ inputPath: stringFieldSchema('Path to a real Inochi .inp puppet') }, ['inputPath']);
  const inspectLike = (name: 'puppet_open' | 'puppet_inspect', description: string) => tool(name, description, inputOnlySchema, (input) => client.inspectPuppet({ inputPath: input.inputPath as string }), (input) => requiredString(input, 'inputPath') ? null : `${name} requires inputPath`);

  return [
    tool('rig_project_build', 'Build a complete v2 rig project through the canonical semantic orchestration path.', objectSchema({
      manifest: { type: 'object', description: 'Versioned rig-project manifest object' },
      projectDir: stringFieldSchema('Directory containing layered source assets referenced by the manifest'),
      outputDir: stringFieldSchema('Destination directory for puppet, previews, QA, and provenance'),
      outputName: stringFieldSchema('Optional output basename'),
      profiles: { type: 'object', additionalProperties: { type: 'object' }, description: 'Optional explicit standard-rig motion profiles keyed by motion ID' },
      qaProfile: { type: 'object', description: 'Optional rig QA thresholds/profile' },
      overwrite: { type: 'boolean' },
      repair: { type: 'boolean' },
      outputFormat: { type: 'string', enum: ['auto', 'inp1', 'inp2'], description: 'Output puppet format (auto uses INP2 if current-format probe is installed, otherwise INP1)' },
    }, ['manifest', 'projectDir', 'outputDir']), (input) => client.buildRigProject({
      manifest: input.manifest,
      projectDir: input.projectDir as string,
      outputDir: input.outputDir as string,
      ...(typeof input.outputName === 'string' && input.outputName.trim().length ? { outputName: input.outputName } : {}),
      ...(record(input.profiles) ? { profiles: input.profiles as NonNullable<Parameters<AuthoringClient['buildRigProject']>[0]['profiles']> } : {}),
      ...(record(input.qaProfile) ? { qaProfile: input.qaProfile as NonNullable<Parameters<AuthoringClient['buildRigProject']>[0]['qaProfile']> } : {}),
      ...(typeof input.overwrite === 'boolean' ? { overwrite: input.overwrite } : {}),
      ...(typeof input.repair === 'boolean' ? { repair: input.repair } : {}),
      ...(input.outputFormat === 'auto' || input.outputFormat === 'inp1' || input.outputFormat === 'inp2' ? { outputFormat: input.outputFormat } : {}),
    }), (input) => {
      if (!record(input.manifest)) return 'rig_project_build requires manifest object';
      if (!requiredString(input, 'projectDir')) return 'rig_project_build requires projectDir';
      if (!requiredString(input, 'outputDir')) return 'rig_project_build requires outputDir';
      if (input.outputName !== undefined && !requiredString(input, 'outputName')) return 'rig_project_build outputName must be a non-empty string';
      if (input.profiles !== undefined && !record(input.profiles)) return 'rig_project_build profiles must be an object';
      if (input.qaProfile !== undefined && !record(input.qaProfile)) return 'rig_project_build qaProfile must be an object';
      if (input.overwrite !== undefined && typeof input.overwrite !== 'boolean') return 'rig_project_build overwrite must be boolean';
      if (input.repair !== undefined && typeof input.repair !== 'boolean') return 'rig_project_build repair must be boolean';
      if (input.outputFormat !== undefined && input.outputFormat !== 'auto' && input.outputFormat !== 'inp1' && input.outputFormat !== 'inp2') return 'rig_project_build outputFormat must be auto, inp1, or inp2';
      return null;
    }),
    tool('rig_project_normalize', 'Validate, normalize, and fingerprint a v2 rig-project manifest through the canonical semantic core.', objectSchema({ manifest: { type: 'object', description: 'Versioned rig-project manifest object' } }, ['manifest']), (input) => client.normalizeRigProject({ manifest: input.manifest }), (input) => record(input.manifest) ? null : 'rig_project_normalize requires manifest object'),
    tool('puppet_create', 'Create a minimal real Inochi puppet.', objectSchema({ outputPath: stringFieldSchema('Destination .inp path'), name: stringFieldSchema('Puppet display name') }, ['outputPath', 'name']), (input) => client.createPuppet({ outputPath: input.outputPath as string, name: input.name as string }), (input) => {
      if (!requiredString(input, 'outputPath')) return 'puppet_create requires outputPath';
      if (!requiredString(input, 'name')) return 'puppet_create requires name';
      return null;
    }),
    inspectLike('puppet_open', 'Open and semantically inspect a real Inochi puppet.'),
    inspectLike('puppet_inspect', 'Inspect a real Inochi puppet.'),
    tool('puppet_validate', 'Validate and inspect a real Inochi puppet.', inputOnlySchema, (input) => client.validatePuppet({ inputPath: input.inputPath as string }), (input) => requiredString(input, 'inputPath') ? null : 'puppet_validate requires inputPath'),
    tool('puppet_save', 'Save a real Inochi puppet to a distinct .inp path.', objectSchema({ inputPath: stringFieldSchema('Source .inp path'), outputPath: stringFieldSchema('Destination .inp path') }, ['inputPath', 'outputPath']), (input) => client.savePuppet({ inputPath: input.inputPath as string, outputPath: input.outputPath as string }), (input) => {
      if (!requiredString(input, 'inputPath')) return 'puppet_save requires inputPath';
      if (!requiredString(input, 'outputPath')) return 'puppet_save requires outputPath';
      return null;
    }),
    tool('puppet_edit', 'Apply semantic authoring operations and save to a distinct real .inp path.', objectSchema({ inputPath: stringFieldSchema('Source .inp path'), outputPath: stringFieldSchema('Destination .inp path'), operations: { type: 'array', minItems: 1, items: { type: 'object' } } }, ['inputPath', 'outputPath', 'operations']), (input) => client.editPuppet({ inputPath: input.inputPath as string, outputPath: input.outputPath as string, operations: input.operations as Parameters<AuthoringClient['editPuppet']>[0]['operations'] }), (input) => {
      if (!requiredString(input, 'inputPath')) return 'puppet_edit requires inputPath';
      if (!requiredString(input, 'outputPath')) return 'puppet_edit requires outputPath';
      if (!Array.isArray(input.operations) || input.operations.length === 0) return 'puppet_edit requires at least one operation';
      return null;
    }),
    tool('preview_render', 'Render a deterministic headless PNG preview at an optional semantic parameter state.', objectSchema({ inputPath: stringFieldSchema('Source .inp path'), outputPath: stringFieldSchema('Destination PNG path'), width: { type: 'integer', minimum: 16, maximum: 4096 }, height: { type: 'integer', minimum: 16, maximum: 4096 }, parameters: { type: 'object', additionalProperties: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'number' } } } }, ['inputPath', 'outputPath']), (input) => {
      const request: Parameters<AuthoringClient['renderPreview']>[0] = {
        inputPath: input.inputPath as string,
        outputPath: input.outputPath as string,
      };
      if (input.width !== undefined) request.width = input.width as number;
      if (input.height !== undefined) request.height = input.height as number;
      if (input.parameters !== undefined) request.parameters = input.parameters as NonNullable<Parameters<AuthoringClient['renderPreview']>[0]['parameters']>;
      return client.renderPreview(request);
    }, (input) => {
      if (!requiredString(input, 'inputPath')) return 'preview_render requires inputPath';
      if (!requiredString(input, 'outputPath')) return 'preview_render requires outputPath';
      for (const key of ['width', 'height'] as const) { const value = input[key]; if (value !== undefined && (!Number.isInteger(value as number) || (value as number) < 16 || (value as number) > 4096)) return `preview_render ${key} must be an integer between 16 and 4096`; }
      if (input.parameters !== undefined && !record(input.parameters)) return 'preview_render parameters must be an object';
      return null;
    }),
    tool('parameter_evaluate', 'Apply parameter values, report bound target values, and verify restoration.', objectSchema({ inputPath: stringFieldSchema('Source .inp path'), values: { type: 'object', minProperties: 1, additionalProperties: { type: 'array' } } }, ['inputPath', 'values']), (input) => client.evaluateParameters({ inputPath: input.inputPath as string, values: input.values as Parameters<AuthoringClient['evaluateParameters']>[0]['values'] }), (input) => {
      if (!requiredString(input, 'inputPath')) return 'parameter_evaluate requires inputPath';
      const values = record(input.values);
      if (!values || Object.keys(values).length === 0) return 'parameter_evaluate requires values';
      return null;
    }),
  ];
}
