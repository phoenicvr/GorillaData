// IMPORTANT: This example belongs in a trusted server-side .NET service, NOT in a Unity client build.
// Never distribute the GorillaData server key with a game. Client -> your game server -> GorillaData.
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;

public sealed class GorillaDataServerExample
{
    private readonly HttpClient http;
    private readonly string baseUrl;
    private readonly string titleId;
    private readonly string serverKey;

    public GorillaDataServerExample(HttpClient http, string baseUrl, string titleId, string serverKey)
    {
        this.http = http;
        this.baseUrl = baseUrl.TrimEnd('/');
        this.titleId = titleId;
        this.serverKey = serverKey;
    }

    public async Task<string> RegisterPlayer(string username, string password, string displayName)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post,
            $"{baseUrl}/api/server/{titleId}/players/register");
        request.Headers.Add("X-GorillaData-Server-Key", serverKey);
        request.Content = JsonContent.Create(new { username, password, displayName });
        using var response = await http.SendAsync(request);
        response.EnsureSuccessStatusCode();
        var result = await response.Content.ReadFromJsonAsync<RegisterResponse>();
        return result.player.playerId;
    }

    private sealed class RegisterResponse { public Player player { get; set; } }
    private sealed class Player { public string playerId { get; set; } public string displayName { get; set; } }
}
