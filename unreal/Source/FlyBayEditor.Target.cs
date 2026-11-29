using UnrealBuildTool;

public class FlyBayEditorTarget : TargetRules
{
	public FlyBayEditorTarget(TargetInfo Target) : base(Target)
	{
		Type = TargetType.Editor;
		DefaultBuildSettings = BuildSettingsVersion.Latest;
		IncludeOrderVersion = EngineIncludeOrderVersion.Latest;
		ExtraModuleNames.Add("FlyBay");
	}
}
