using UnrealBuildTool;

public class FlyBay : ModuleRules
{
	public FlyBay(ReadOnlyTargetRules Target) : base(Target)
	{
		PCHUsage = PCHUsageMode.UseExplicitOrSharedPCHs;

		PublicDependencyModuleNames.AddRange(new string[]
		{
			"Core", "CoreUObject", "Engine", "InputCore", "EnhancedInput",
			"CesiumRuntime"
		});

		PrivateDependencyModuleNames.AddRange(new string[]
		{
			"HTTP", "Json", "JsonUtilities", "WebSockets"
		});

		PublicIncludePaths.Add(ModuleDirectory);
	}
}
