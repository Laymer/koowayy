package com.laymer.koowayy.bootstrap.station;

import static com.laymer.koowayy.bootstrap.SeedIds.id;

import com.laymer.koowayy.bootstrap.MaterialCatalogue;
import com.laymer.koowayy.geometry.DefinitionValidator;
import com.laymer.koowayy.scene.SceneBuilder;
import java.math.BigDecimal;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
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

  private static final String HEATING = "District heating transfer station";

  private record Sample(Station station, String name, String description) {
    static Sample heating() {
      return new Sample(FullStation.generate(), "Kőris District Heating Station", HEATING);
    }
  }

  private record Marker(UUID id, String code, String description) {}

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
    installStations(jdbc, List.of(Sample.heating()));
  }

  public static void installNetwork(JdbcClient jdbc) {
    var city = HarborCity.generate();
    var matra = NuclearCampus.generate(city);
    installStations(
        jdbc,
        List.of(
            Sample.heating(),
            nuclearSample(matra),
            new Sample(city, "Harbor City", "Metropolitan districts on the Mátra power grid")));
  }

  private static Sample nuclearSample(Station nuclear) {
    return new Sample(
        nuclear,
        "Mátra Nuclear Power Station",
        "Illustrative nuclear power station with a cutaway containment building");
  }

  public static void installDemo(JdbcClient jdbc, boolean includeStation, Station nuclear) {
    if (!nuclear.plantCode().equals(Station.NUCLEAR))
      throw new IllegalArgumentException("Expected the nuclear facility");
    var matra = nuclearSample(nuclear);
    installStations(jdbc, includeStation ? List.of(Sample.heating(), matra) : List.of(matra));
  }

  private static void installStations(JdbcClient jdbc, List<Sample> samples) {
    prepare(jdbc, samples);
    // All projections must see the same validated definitions, including shared hardware.
    var stations = samples.stream().map(Sample::station).toList();
    catalogue(jdbc, sharedCatalogue(stations));
    DefinitionValidator.validate(jdbc);
    for (var station : stations) {
      var inventory = StationInventory.inspect(station);
      int assemblies = hierarchy(jdbc, station, 0);
      place(jdbc, station);
      publish(jdbc, station.plantId(), inventory.instances(), assemblies);
      LoggerFactory.getLogger(StationWriter.class)
          .info("Station inventory {} {}", station.plantCode(), JSON.writeValueAsString(inventory));
    }
  }

  static List<Stock> sharedCatalogue(List<Station> stations) {
    var items = new LinkedHashMap<String, Stock>();
    for (var station : stations) {
      for (var item : station.definitions()) {
        var existing = items.putIfAbsent(item.code(), item);
        if (existing != null && !existing.equals(item))
          throw new IllegalArgumentException("Conflicting definition " + item.code());
      }
    }
    return List.copyOf(items.values());
  }

  public static void installStress(JdbcClient jdbc, Hall hall) {
    var station = new Station();
    prepare(jdbc, List.of(new Sample(station, "Valve test hall", hall.description)));
    int offset = 0;
    for (int i = 0; i < hall.roots; i++) {
      var block = hall.generate.apply(i);
      if (i == 0) {
        catalogue(jdbc, block.definitions());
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
    publish(jdbc, station.plantId(), expected, offset);
    LoggerFactory.getLogger(StationWriter.class)
        .info("{}: {} assemblies, {} parts", hall.description, offset, expected);
  }

  private static void prepare(JdbcClient jdbc, List<Sample> samples) {
    if (!TransactionSynchronizationManager.isActualTransactionActive())
      throw new IllegalStateException("Station installation needs a transaction");
    // SeedConfiguration holds the table lock through compatibility checks and publication.
    var allowed = new HashSet<Marker>();
    for (var sample : samples) {
      var s = sample.station();
      allowed.add(new Marker(s.plantId(), s.plantCode(), sample.description()));
      if (HEATING.equals(sample.description()))
        allowed.add(new Marker(s.plantId(), s.plantCode(), "DN100 joint fixture"));
    }
    var installed =
        jdbc.sql("SELECT id, code, description FROM plant")
            .query((row, index) ->
                new Marker(row.getObject(1, UUID.class), row.getString(2), row.getString(3)))
            .list();
    if (!allowed.containsAll(installed))
      throw new IllegalStateException("Use a separate Compose project for incompatible fixtures");
    MaterialCatalogue.install(jdbc);
    if (samples.stream().anyMatch(sample -> sample.station().plantCode().equals(Station.CITY)))
      MaterialCatalogue.installCity(jdbc);
    DefinitionValidator.register(jdbc);
    for (var sample : samples) {
      var s = sample.station();
      jdbc.sql(
              """
              INSERT INTO plant(id,code,name,description) VALUES (?,?,?,?)
              ON CONFLICT (id) DO UPDATE SET description=EXCLUDED.description WHERE plant.description IS DISTINCT FROM EXCLUDED.description
              """)
          .params(s.plantId(), s.plantCode(), sample.name(), sample.description())
          .update();
      jdbc.sql("SELECT id FROM plant WHERE id=? FOR UPDATE")
          .param(s.plantId())
          .query(UUID.class)
          .single();
    }
  }

  private static void publish(JdbcClient jdbc, UUID plant, int expected, int assemblies) {
    if (jdbc.sql("SELECT count(*) FROM assembly WHERE plant_id=?")
            .param(plant)
            .query(Integer.class)
            .single()
        != assemblies)
      throw new IllegalStateException("Unexpected existing assemblies in sample plant");
    if (jdbc.sql("SELECT count(*) FROM part_instance WHERE plant_id=?")
            .param(plant)
            .query(Integer.class)
            .single()
        != expected)
      throw new IllegalStateException("Unexpected existing inventory in sample plant");
    new SceneBuilder(jdbc).rebuild(plant);
  }

  private static void catalogue(JdbcClient jdbc, List<Stock> items) {
    var categories = new LinkedHashMap<String, Ratings>();
    for (var item : items) {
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

  private record AssemblyRow(
      UUID id,
      UUID parent,
      String code,
      String name,
      String kind,
      Pose pose,
      java.util.Map<String, Object> properties) {}

  private record PartRow(
      UUID id, UUID parent, UUID definition, String code, Pose pose, BigDecimal probability) {}

  private static int hierarchy(JdbcClient jdbc, Station s, int offset) {
    var rows =
        s.assemblies().stream()
            .map(a ->
                new AssemblyRow(
                    s.assemblyId(a.code()),
                    s.assemblyId(a.parent()),
                    a.code(),
                    a.name(),
                    a.type(),
                    a.pose(),
                    s.properties(a.code())))
            .toList();
    // Insert the hierarchy in one statement so the cycle trigger sees every new edge.
    int count =
        jdbc.sql(
                """
                INSERT INTO assembly(id,plant_id,parent_assembly_id,code,name,assembly_type,
                position_x,position_y,position_z,rotation_x,rotation_y,rotation_z,sort_order,properties)
                SELECT r.id,?,r.parent,r.code,r.name,r.kind,p.x/1000,p.y/1000,p.z/1000,p.rx,p.ry,p.rz,? + r.ordinality,r.properties
                FROM ROWS FROM (jsonb_to_recordset(?::jsonb) AS (id uuid,parent uuid,code text,name text,kind text,pose jsonb,properties jsonb)) WITH ORDINALITY AS r
                CROSS JOIN LATERAL jsonb_to_record(r.pose) p(x float8,y float8,z float8,rx float8,ry float8,rz float8)
                ON CONFLICT(id) DO UPDATE SET parent_assembly_id=EXCLUDED.parent_assembly_id,name=EXCLUDED.name,
                  assembly_type=EXCLUDED.assembly_type,position_x=EXCLUDED.position_x,position_y=EXCLUDED.position_y,
                  position_z=EXCLUDED.position_z,rotation_x=EXCLUDED.rotation_x,rotation_y=EXCLUDED.rotation_y,
                  rotation_z=EXCLUDED.rotation_z,sort_order=EXCLUDED.sort_order,
                  properties=assembly.properties || EXCLUDED.properties
                WHERE assembly.plant_id=EXCLUDED.plant_id
                """)
            .params(s.plantId(), offset, JSON.writeValueAsString(rows))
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
                    s.assemblyId(p.parent()),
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
          .params(s.plantId(), JSON.writeValueAsString(batch))
          .update();
    }
  }
}
