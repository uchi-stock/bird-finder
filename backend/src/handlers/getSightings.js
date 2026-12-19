"use strict";

const { DynamoDBClient, QueryCommand } = require("@aws-sdk/client-dynamodb");
const { jsonResponse } = require("../shared/httpResponse");
const { parseTiles } = require("../tile");

const PER_TILE_LIMIT = 200;
const MAX_ITEMS = 1000;

function createHandler({ ddb, env = process.env }) {
  const origin = env.ALLOWED_ORIGIN;

  return async function handler(event) {
    try {
      const tiles = parseTiles(event?.queryStringParameters?.tiles);
      if (!tiles) return jsonResponse(origin, 400, { message: "tiles は 'a:b,c:d' の形式で、25区画以内・日本国内で指定してください" });
      const results = await Promise.all(
        tiles.map((tile) =>
          ddb.send(
            new QueryCommand({
              TableName: env.SIGHTINGS_TABLE,
              KeyConditionExpression: "tile = :t",
              ExpressionAttributeValues: { ":t": { S: tile } },
              ScanIndexForward: false, // 新しい日付から
              Limit: PER_TILE_LIMIT,
            })
          )
        )
      );
      // 区画ごとの取得結果は区画内では新しい順だが、区画をまたぐと並びは
      // 区画の指定順になる。そのまま上限で切ると、先の区画の古い投稿が
      // 後の区画の新しい投稿を押し出してしまうため、全区画分を日付の
      // 新しい順に並べ直してから上限で切る（同日同士の順序は安定ソートで保つ）
      const items = results
        .flatMap((r) => r.Items ?? [])
        .map((i) => ({ speciesId: i.speciesId.S, date: i.date.S, lat: Number(i.lat.N), lon: Number(i.lon.N) }))
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, MAX_ITEMS);
      const res = jsonResponse(origin, 200, { items });
      res.headers["Cache-Control"] = "public, max-age=60";
      return res;
    } catch (error) {
      console.error(error);
      return jsonResponse(origin, 500, { message: "Internal Server Error" });
    }
  };
}

module.exports = { createHandler, PER_TILE_LIMIT, MAX_ITEMS };
module.exports.handler = createHandler({ ddb: new DynamoDBClient({}) });
