using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

namespace NutriPlan.Infrastructure.Persistence.Migrations;

// Per-person AI usage by day (owner's request, 2026-12-18): who, which feature, how many calls and the estimated cost, for
// the per-person daily cap and the owner's usage report. Never prompts, answers or diary data. Rows older than 90 days are
// deleted by AiMeter. Additive only: dropping it loses nothing else.
[DbContext(typeof(NutriPlanDbContext))]
[Migration("20261218200000_AiUsageDaily")]
public sealed class AiUsageDaily : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder) => migrationBuilder.Sql("""
        CREATE TABLE ai_usage_daily (
            day date NOT NULL, user_id uuid NOT NULL, feature text NOT NULL,
            calls bigint NOT NULL, estimated_usd numeric NOT NULL,
            PRIMARY KEY (day, user_id, feature)
        )
        """);

    protected override void Down(MigrationBuilder migrationBuilder) => migrationBuilder.DropTable("ai_usage_daily");
}
