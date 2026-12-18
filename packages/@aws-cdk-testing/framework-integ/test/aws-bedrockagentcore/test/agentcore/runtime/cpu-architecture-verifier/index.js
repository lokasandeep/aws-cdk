/* eslint-disable */
// Plain .js on purpose: bundled by esbuild at synth, and kept out of the package's tsc build (which
// compiles only **/*.ts). The bedrock-agentcore-control SDK pinned by this package (3.1166.0) does
// not model cpuConfigurations, so the parsed command output drops it. The handler reads the raw
// GetAgentRuntime JSON instead, which returns cpuConfigurations[].architecture.
const { Readable } = require('stream');
const { BedrockAgentCoreControlClient, GetAgentRuntimeCommand } = require('@aws-sdk/client-bedrock-agentcore-control');

const client = new BedrockAgentCoreControlClient({});

async function readBody(body) {
  if (body == null) {
    return '';
  }
  if (typeof body === 'string') {
    return body;
  }
  if (Buffer.isBuffer(body)) {
    return body.toString('utf8');
  }
  if (body instanceof Uint8Array) {
    return Buffer.from(body).toString('utf8');
  }
  const chunks = [];
  for await (const chunk of body) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

// Returns the deployed runtime's CPU architecture (for example "X86_64").
exports.handler = async (event) => {
  const command = new GetAgentRuntimeCommand({ agentRuntimeId: event.agentRuntimeId });
  let rawBody;
  // Run after the HTTP call and before schema deserialization, which would drop the unmodeled field.
  command.middlewareStack.addRelativeTo((next) => async (args) => {
    const result = await next(args);
    const response = result.response;
    if (response && response.body != null) {
      rawBody = await readBody(response.body);
      response.body = Readable.from(Buffer.from(rawBody));
    }
    return result;
  }, {
    name: 'captureGetAgentRuntimeBody',
    relation: 'after',
    toMiddleware: 'deserializerMiddleware',
  });

  await client.send(command);
  const parsed = JSON.parse(rawBody);
  const architecture = parsed.cpuConfigurations?.[0]?.architecture;
  console.log(`GetAgentRuntime returned cpuArchitecture=${architecture}`);
  return architecture;
};
