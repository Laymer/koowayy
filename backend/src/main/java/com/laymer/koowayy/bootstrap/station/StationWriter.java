package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.SeedIds.id;
import static com.laymer.koowayy.bootstrap.station.Station.PLANT;

import com.laymer.koowayy.bootstrap.MaterialCatalogue;
import com.laymer.koowayy.geometry.DefinitionValidator;
import com.laymer.koowayy.scene.SceneBuilder;
import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.UUID;
import java.util.function.IntFunction;
import java.util.stream.Gatherers;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.json.JsonMapper;

/** Install the synthetic sample through the migration connection only. */
public final class StationWriter {
  private static final JsonMapper JSON = JsonMapper.builder().build();

  private static final String STATION = "District heating transfer station";

  public enum Hall {
    STRESS("DN100 valve stress fixture", StressStation.ROWS, StressStation::row),
    MILLION("DN100 valve million-part fixture", StressStation.TILES, StressStation::tile);

    private final String description;
    private final int roots;
    private final IntFunction<Station> generate;

    Hall(String description, int roots, IntFunction<Station> generate) {
      this.description = description;
      this.roots = roots;
      this.generate = generate;
    }
  }

  private StationWriter() {}

  public static void install(JdbcClient jdbc) {
    prepare(jdbc, STATION);
    var station = FullStation.generate();
    var inventory = StationInventory.inspect(station);
    catalogue(jdbc, station);
    DefinitionValidator.validate(jdbc);
    int assemblies = hierarchy(jdbc, station, 0);
    place(jdbc, station);
    publish(jdbc, inventory.instances(), assemblies);
    LoggerFactory.getLogger(StationWriter.class)
        .info("Station inventory {}", JSON.writeValueAsString(inventory));
  }

  public static void installStress(JdbcClient jdbc, Hall hall) {
    prepare(jdbc, hall.description);
    int offset = 0;
    for (int i = 0; i < hall.roots; i++) {
      var block = hall.generate.apply(i);
      if (i == 0) {
        catalogue(jdbc, block);
        DefinitionValidator.validate(jdbc);
      }
      offset += hierarchy(jdbc, block, offset);
      place(jdbc, block);
    }
    // Autovacuum cannot see the new rows until commit. Give subtree lookups
    // current cardinalities before reading each tile in this transaction.
    jdbc.sql("ANALYZE assembly (plant_id, parent_assembly_id)").update();
    jdbc.sql("ANALYZE part_instance (plant_id, parent_assembly_id)").update();
    int expected = hall.roots * StressStation.PARTS_PER_ROOT;
    publish(jdbc, expected, offset);
    LoggerFactory.getLogger(StationWriter.class)
        .info("{}: {} assemblies, {} parts", hall.description, offset, expected);
  }

  private static void prepare(JdbcClient jdbc, String description) {
    if (!TransactionSynchronizationManager.isActualTransactionActive())
      throw new IllegalStateException("Station installation needs a transaction");
    // All four samples reuse the same plant UUID. Only the joint may grow into the station.
    boolean station = description.equals(STATION);
    var incompatible =
        station
            ? jdbc.sql("SELECT EXISTS (SELECT FROM plant WHERE id = ? AND description IN (?,?))")
                .params(PLANT, Hall.STRESS.description, Hall.MILLION.description)
            : jdbc.sql(
                    "SELECT EXISTS (SELECT FROM plant WHERE id <> ? OR description IS DISTINCT FROM ?)")
                .params(PLANT, description);
    if (incompatible.query(Boolean.class).single())
      throw new IllegalStateException(
          "Use separate Compose projects for the station, stress and stress-million fixtures");
    MaterialCatalogue.install(jdbc);
    DefinitionValidator.register(jdbc);
    jdbc.sql(
            """
            INSERT INTO plant(id,code,name,description) VALUES (?,?,?,?)
            ON CONFLICT (id) DO UPDATE SET description=EXCLUDED.description WHERE plant.description IS DISTINCT FROM EXCLUDED.description
            """)
        .params(
            PLANT,
            Station.CODE,
            station ? "Kőris District Heating Station" : "Valve test hall",
            description)
        .update();
    jdbc.sql("SELECT id FROM plant WHERE id=? FOR UPDATE").param(PLANT).query(UUID.class).single();
  }

  private static void publish(JdbcClient jdbc, int expected, int assemblies) {
    if (jdbc.sql("SELECT count(*) FROM assembly WHERE plant_id=?")
            .param(PLANT)
            .query(Integer.class)
            .single()
        != assemblies)
      throw new IllegalStateException("Unexpected existing assemblies in sample plant");
    if (jdbc.sql("SELECT count(*) FROM part_instance WHERE plant_id=?")
            .param(PLANT)
            .query(Integer.class)
            .single()
        != expected)
      throw new IllegalStateException("Unexpected existing inventory in sample plant");
    new SceneBuilder(jdbc).rebuild(PLANT);
  }

  private static void catalogue(JdbcClient jdbc, Station s) {
    var categories = new LinkedHashMap<String, Ratings>();
    for (var item : s.definitions()) {
      var r = Ratings.of(item);
      if (categories.putIfAbsent(r.category(), r) == null) {
        jdbc.sql(
                """
                INSERT INTO part_category(id,code,name,property_schema,property_metadata)
                VALUES (?,?,?,?::jsonb,?::jsonb) ON CONFLICT(id) DO UPDATE SET
                 name=EXCLUDED.name, property_schema=EXCLUDED.property_schema,
                 property_metadata=EXCLUDED.property_metadata
                """)
            .params(
                id("category", r.category()),
                r.category(),
                r.label(),
                JSON.writeValueAsString(r.schema()),
                JSON.writeValueAsString(r.metadata()))
            .update();
      }
      var model = item.modelId() != null;
      jdbc.sql(
              """
              INSERT INTO part_definition(id,code,name,category_id,material_id,length_mm,width_mm,height_mm,weight_kg,
              geometry_type,geometry_generator,geometry_version,geometry_parameters,model_asset_id,
              specific_properties,default_failure_percent,default_failure_period)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?::jsonb,?,?::jsonb,?,'YEAR')
              ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,category_id=EXCLUDED.category_id,
                 material_id=EXCLUDED.material_id,length_mm=EXCLUDED.length_mm,width_mm=EXCLUDED.width_mm,
                 height_mm=EXCLUDED.height_mm,weight_kg=EXCLUDED.weight_kg,geometry_type=EXCLUDED.geometry_type,
                 geometry_generator=EXCLUDED.geometry_generator,geometry_version=EXCLUDED.geometry_version,
                 geometry_parameters=EXCLUDED.geometry_parameters,model_asset_id=EXCLUDED.model_asset_id,
                 specific_properties=EXCLUDED.specific_properties,default_failure_percent=EXCLUDED.default_failure_percent,
                 default_failure_period=EXCLUDED.default_failure_period,revision=part_definition.revision+1
              WHERE (to_jsonb(part_definition)-'revision'-'description') IS DISTINCT FROM
                    (to_jsonb(EXCLUDED)-'revision'-'description')
              """)
          .params(
              id("definition", item.code()),
              item.code(),
              item.name(),
              id("category", r.category()),
              id("material", item.material()),
              item.length(),
              item.width(),
              item.height(),
              item.weight(),
              model ? "MODEL_FILE" : "GENERATED",
              item.generator(),
              model ? null : item.version(),
              model ? null : JSON.writeValueAsString(item.parameters()),
              item.modelId(),
              JSON.writeValueAsString(r.properties()),
              r.percent())
          .update();
    }
  }

  private static UUID parent(String code) {
    return code == null ? null : id("assembly", Station.CODE + "/" + code);
  }

  private record AssemblyRow(
      UUID id, UUID parent, String code, String name, String kind, Pose pose) {}

  private record PartRow(
      UUID id, UUID parent, UUID definition, String code, Pose pose, BigDecimal probability) {}

  private static int hierarchy(JdbcClient jdbc, Station s, int offset) {
    var rows =
        s.assemblies().stream()
            .map(a ->
                new AssemblyRow(
                    a.uuid(), parent(a.parent()), a.code(), a.name(), a.type(), a.pose()))
            .toList();
    // Insert the hierarchy in one statement so the cycle trigger sees every new edge.
    int count =
        jdbc.sql(
                """
                INSERT INTO assembly(id,plant_id,parent_assembly_id,code,name,assembly_type,
                position_x,position_y,position_z,rotation_x,rotation_y,rotation_z,sort_order)
                SELECT r.id,?,r.parent,r.code,r.name,r.kind,p.x/1000,p.y/1000,p.z/1000,p.rx,p.ry,p.rz,? + r.ordinality
                FROM ROWS FROM (jsonb_to_recordset(?::jsonb) AS (id uuid,parent uuid,code text,name text,kind text,pose jsonb)) WITH ORDINALITY AS r
                CROSS JOIN LATERAL jsonb_to_record(r.pose) p(x float8,y float8,z float8,rx float8,ry float8,rz float8)
                ON CONFLICT(id) DO UPDATE SET parent_assembly_id=EXCLUDED.parent_assembly_id,name=EXCLUDED.name,
                  assembly_type=EXCLUDED.assembly_type,position_x=EXCLUDED.position_x,position_y=EXCLUDED.position_y,
                  position_z=EXCLUDED.position_z,rotation_x=EXCLUDED.rotation_x,rotation_y=EXCLUDED.rotation_y,
                  rotation_z=EXCLUDED.rotation_z,sort_order=EXCLUDED.sort_order
                WHERE assembly.plant_id=EXCLUDED.plant_id
                """)
            .params(PLANT, offset, JSON.writeValueAsString(rows))
            .update();
    if (count != rows.size()) throw new IllegalStateException("Assembly identity collision");
    return count;
  }

  private static void place(JdbcClient jdbc, Station s) {
    var batches =
        s.parts().stream()
            .map(p ->
                new PartRow(
                    p.uuid(),
                    parent(p.parent()),
                    id("definition", p.item().code()),
                    p.code(),
                    p.pose(),
                    Ratings.override(p)))
            .gather(Gatherers.windowFixed(1000))
            .iterator();
    while (batches.hasNext()) {
      var batch = batches.next();
      jdbc.sql(
              """
              INSERT INTO part_instance(id,plant_id,parent_assembly_id,definition_id,instance_code,
              position_x,position_y,position_z,rotation_x,rotation_y,rotation_z,failure_percent_override,failure_period_override)
              SELECT r.id,?,r.parent,r.definition,r.code,p.x/1000,p.y/1000,p.z/1000,p.rx,p.ry,p.rz,
                  r.probability,CASE WHEN r.probability IS NOT NULL THEN 'YEAR' END
              FROM jsonb_to_recordset(?::jsonb) r(id uuid,parent uuid,definition uuid,code text,pose jsonb,probability numeric)
              CROSS JOIN LATERAL jsonb_to_record(r.pose) p(x float8,y float8,z float8,rx float8,ry float8,rz float8)
              ON CONFLICT(id) DO UPDATE SET definition_id=EXCLUDED.definition_id,
                parent_assembly_id=EXCLUDED.parent_assembly_id,position_x=EXCLUDED.position_x,position_y=EXCLUDED.position_y,
                position_z=EXCLUDED.position_z,rotation_x=EXCLUDED.rotation_x,rotation_y=EXCLUDED.rotation_y,
                rotation_z=EXCLUDED.rotation_z,failure_percent_override=EXCLUDED.failure_percent_override,
                failure_period_override=EXCLUDED.failure_period_override
              WHERE part_instance.plant_id=EXCLUDED.plant_id AND part_instance IS DISTINCT FROM EXCLUDED
              """)
          .params(PLANT, JSON.writeValueAsString(batch))
          .update();
    }
  }
}
