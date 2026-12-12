import { DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3";
import {
  m04Bucket,
  m04Storage,
} from "../../backend/services/src/m04/storage/s3";
import { cleanupFixtures, owner } from "./m01-fixtures";

export async function cleanupSubmissionFixture(
  suffix: string,
  workspaceId?: string,
) {
  if (workspaceId) {
    const bucket = m04Bucket();
    const objects = await m04Storage.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: `ws/${workspaceId}/`,
      }),
    );
    for (const object of objects.Contents ?? []) {
      if (object.Key)
        await m04Storage.send(
          new DeleteObjectCommand({ Bucket: bucket, Key: object.Key }),
        );
    }
    const events = await owner.outboxEvent.findMany({
      where: { payload: { path: ["workspaceId"], equals: workspaceId } },
      select: { id: true },
    });
    const ids = events.map(({ id }) => id);
    await owner.emailDelivery.deleteMany({
      where: { outboxEventId: { in: ids } },
    });
    await owner.outboxEvent.deleteMany({ where: { id: { in: ids } } });
  }
  await cleanupFixtures(suffix);
}
