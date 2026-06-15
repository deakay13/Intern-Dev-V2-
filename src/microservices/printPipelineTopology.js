import { fileURLToPath } from "url";
import { buildPipelineTopology } from "./pipelineTopology.js";

function printText(topology) {
  console.log(`Microservices enabled: ${topology.enabled}`);
  console.log(`Deployment mode: ${topology.deploymentMode}`);
  console.log(`Object storage: ${topology.sharedResources.objectStorage.provider}/${topology.sharedResources.objectStorage.bucket}`);
  console.log(`RabbitMQ exchange: ${topology.sharedResources.rabbitMq.exchange}`);
  console.log(`Proxy manager enabled: ${topology.sharedResources.proxyManager.enabled}`);
  console.log("");
  console.log("Services:");

  for (const service of topology.services) {
    console.log(`- ${service.flowNumber} ${service.name} (${service.id})`);
    if (service.script) {
      console.log(`  script: ${service.script}`);
    }
    if (service.consumes.length) {
      console.log(`  consumes: ${service.consumes.join(", ")}`);
    }
    if (service.produces.length) {
      console.log(`  produces: ${service.produces.join(", ")}`);
    }
    if (service.usesProxy) {
      console.log("  proxy: required");
    }
  }
}

function isExecutedDirectly() {
  return process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
}

if (isExecutedDirectly()) {
  const topology = buildPipelineTopology();
  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(topology, null, 2));
  } else {
    printText(topology);
  }
}
