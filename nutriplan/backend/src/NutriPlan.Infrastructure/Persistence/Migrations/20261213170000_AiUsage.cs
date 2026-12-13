using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace NutriPlan.Infrastructure.Persistence.Migrations;

// Operational aggregates only. No account IDs, prompts, results or diary data.
[DbContext(typeof(NutriPlanDbContext))]
[Migration("20261213170000_AiUsage")]
public sealed class AiUsage : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ai_usage (
            month date NOT NULL, feature text NOT NULL, model text NOT NULL,
            calls bigint NOT NULL, failures bigint NOT NULL, elapsed_ms bigint NOT NULL,
            input_tokens bigint NOT NULL, output_tokens bigint NOT NULL,
            estimated_usd numeric NOT NULL, unpriced bigint NOT NULL,
            PRIMARY KEY (month, feature, model)
        )
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("ai_usage");
}
