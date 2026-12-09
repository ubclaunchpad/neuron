import { Temporal } from "@/lib/temporal";
import SuperJSON from "superjson";

const instance = new SuperJSON();

instance.registerCustom<Temporal.PlainDate, string>(
  {
    isApplicable: (v): v is Temporal.PlainDate =>
      v instanceof Temporal.PlainDate,
    serialize: (v) => v.toJSON(),
    deserialize: (v) => Temporal.PlainDate.from(v),
  },
  "Temporal.PlainDate",
);

instance.registerCustom<Temporal.Instant, string>(
  {
    isApplicable: (v): v is Temporal.Instant => v instanceof Temporal.Instant,
    serialize: (v) => v.toJSON(),
    deserialize: (v) => Temporal.Instant.from(v),
  },
  "Temporal.Instant",
);

export const superjson = {
  serialize: instance.serialize.bind(instance),
  deserialize: instance.deserialize.bind(instance),
};
