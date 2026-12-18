/**
 * Integration test for Runtime `cpuArchitecture`: deploys a V2 runtime on X86_64 and asserts, via a
 * verifier Lambda, that the deployed runtime reports that architecture.
 *
 * The container is built for linux/amd64 so it matches the runtime architecture.
 */

/// !cdk-integ aws-cdk-bedrock-agentcore-runtime-cpu-architecture

import * as path from 'path';
import * as integ from '@aws-cdk/integ-tests-alpha';
import * as cdk from 'aws-cdk-lib';
import * as assets from 'aws-cdk-lib/aws-ecr-assets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as agentcore from 'aws-cdk-lib/aws-bedrockagentcore';

const app = new cdk.App();
const stack = new cdk.Stack(app, 'aws-cdk-bedrock-agentcore-runtime-cpu-architecture');

// Same AgentCore HTTP contract as the platform-version test (GET /ping, POST /invocations on :8080).
// Built for amd64 because the runtime requests X86_64.
const runtimeArtifact = agentcore.AgentRuntimeArtifact.fromAsset(
  path.join(__dirname, 'platformVersionV2Artifact'),
  { platform: assets.Platform.LINUX_AMD64 },
);

const runtime = new agentcore.Runtime(stack, 'TestRuntime', {
  runtimeName: 'integ_cpu_architecture',
  description: 'Integration test for runtime CPU architecture X86_64',
  agentRuntimeArtifact: runtimeArtifact,
  protocolConfiguration: agentcore.ProtocolType.HTTP,
  networkConfiguration: agentcore.RuntimeNetworkConfiguration.usingPublicNetwork(),
  platformVersion: agentcore.PlatformVersion.V2,
  cpuArchitecture: agentcore.CpuArchitecture.X86_64,
});

// The integ awsApiCall provider and the pinned control-plane SDK both drop cpuConfigurations.
// This function reads the raw GetAgentRuntime response.
const verifier = new NodejsFunction(stack, 'CpuArchitectureVerifier', {
  entry: path.join(__dirname, 'cpu-architecture-verifier', 'index.js'),
  runtime: lambda.Runtime.NODEJS_LATEST,
  bundling: { externalModules: [], minify: true },
});
verifier.addToRolePolicy(new iam.PolicyStatement({
  actions: ['bedrock-agentcore:GetAgentRuntime'],
  resources: [runtime.agentRuntimeArn],
}));

const test = new integ.IntegTest(app, 'BedrockAgentCoreRuntimeCpuArchitectureTest', {
  testCases: [stack],
  regions: ['us-east-1'],
});

// Handler returns "X86_64", so the invoke Payload is the JSON-encoded quoted string.
test.assertions.invokeFunction({
  functionName: verifier.functionName,
  payload: JSON.stringify({ agentRuntimeId: runtime.agentRuntimeId }),
}).expect(integ.ExpectedResult.objectLike({ Payload: '"X86_64"' }));

app.synth();
