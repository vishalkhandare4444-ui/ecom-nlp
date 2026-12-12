const grpc = require('@grpc/grpc-js');
const path = require('path');
const protoLoader = require('@grpc/proto-loader');

const PROTO_PATH = path.join(__dirname, 'proto', 'nlp.proto');
const packageDef = protoLoader.loadSync(PROTO_PATH, { keepCase: true, longs: String, enums: String, defaults: true });
const proto = grpc.loadPackageDefinition(packageDef).nlp;

function getClient() {
  const addr = process.env.NLP_GRPC_URI || 'localhost:50051';
  return new proto.NLPService(addr, grpc.credentials.createInsecure());
}

async function search(q, limit = 64) {
  const client = getClient();
  return new Promise((resolve, reject) => {
    client.Search({ q, limit }, (err, res) => {
      if (err) return reject(err);
      resolve((res?.results || []).map((r) => ({ productId: r.product_id, score: r.score })));
    });
  });
}

async function index(products) {
  if (!products?.length) return { indexed: 0 };
  const client = getClient();
  const payload = {
    products: products.map((p) => ({
      id: String(p.id ?? p._id ?? ''),
      name: String(p.name ?? ''),
      brand: String(p.brand ?? ''),
      description: String(p.description ?? ''),
    })),
  };
  return new Promise((resolve, reject) => {
    client.Index(payload, (err, res) => {
      if (err) return reject(err);
      resolve({ indexed: res?.indexed ?? 0 });
    });
  });
}

async function deleteFromIndex(productIds) {
  if (!productIds?.length) return { deleted: 0 };
  const client = getClient();
  return new Promise((resolve, reject) => {
    client.Delete({ product_ids: productIds.map(String) }, (err, res) => {
      if (err) return reject(err);
      resolve({ deleted: res?.deleted ?? 0 });
    });
  });
}

module.exports = { search, index, deleteFromIndex };
