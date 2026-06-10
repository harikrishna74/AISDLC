#!/usr/bin/env python3
"""
Fetch Azure DevOps tickets assigned to Hari Bheemavarapu
using the Infinite-Talent organization
"""
import requests
import json
from urllib.parse import quote

# Azure DevOps information from MCP
ORG = "Infinite-Talent"
ORG_URL = f"https://dev.azure.com/{ORG}"
API_URL = f"{ORG_URL}/_apis"

# User to search for
USER_NAME = "Hari Bheemavarapu"

# WIQL query to find tickets assigned to this user
WIQL_QUERY = {
    "query": f"""
    SELECT [System.Id], [System.Title], [System.State], [System.AssignedTo], 
           [System.WorkItemType], [System.CreatedDate], [System.Priority]
    FROM WorkItems
    WHERE [System.AssignedTo] = @me OR 
          [System.AssignedTo] CONTAINS '{USER_NAME}'
    ORDER BY [System.CreatedDate] DESC
    """
}

def get_projects():
    """List all projects in the organization"""
    url = f"{API_URL}/projects?api-version=7.1"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            data = response.json()
            return data.get('value', [])
        else:
            print(f"❌ Error fetching projects: {response.status_code}")
            print(f"   Response: {response.text}")
            return []
    except Exception as e:
        print(f"❌ Error: {e}")
        return []

def get_work_items_for_project(project_name):
    """Get work items for a specific project"""
    url = f"{API_URL}/{project_name}/_apis/wit/wiql?api-version=7.1"
    try:
        response = requests.post(url, json=WIQL_QUERY, timeout=10)
        if response.status_code == 200:
            data = response.json()
            return data.get('workItems', [])
        elif response.status_code == 401:
            print(f"   ℹ️  Project '{project_name}' requires authentication (401)")
            return []
        else:
            return []
    except Exception as e:
        print(f"   ⚠️  Could not query project: {e}")
        return []

def get_work_item_details(project_name, item_id):
    """Get detailed information about a work item"""
    url = f"{API_URL}/{project_name}/_apis/wit/workitems/{item_id}?api-version=7.1"
    try:
        response = requests.get(url, timeout=10)
        if response.status_code == 200:
            return response.json()
        return None
    except:
        return None

# Main execution
print(f"\n{'='*70}")
print(f"🔍 Searching for tickets assigned to: {USER_NAME}")
print(f"📊 Organization: {ORG}")
print(f"{'='*70}\n")

# Step 1: Get list of projects
print("📋 Fetching projects from Infinite-Talent organization...\n")
projects = get_projects()

if not projects:
    print("❌ No projects found or organization is private.")
    print(f"\nℹ️  To connect to Azure DevOps, add your credentials to .env:")
    print(f"   AZURE_ORG_URL=https://dev.azure.com/Infinite-Talent")
    print(f"   AZURE_PROJECT=<project-name>")
    print(f"   AZURE_PAT=<personal-access-token>")
    exit(1)

print(f"✅ Found {len(projects)} project(s):\n")
for project in projects:
    print(f"   📁 {project['name']}")

# Step 2: Search for work items in each project
all_work_items = []
for project in projects:
    project_name = project['name']
    print(f"\n🔎 Searching in project: {project_name}...")
    items = get_work_items_for_project(project_name)
    all_work_items.extend([(project_name, item) for item in items])

if not all_work_items:
    print(f"\n⚠️  No tickets found for '{USER_NAME}' or requires authentication")
    print(f"\nℹ️  Public query results are limited. To see your private tickets:")
    print(f"   1. Get your Personal Access Token from: https://dev.azure.com/_usersSettings/tokens")
    print(f"   2. Update .env with:")
    print(f"      AZURE_ORG_URL=https://dev.azure.com/Infinite-Talent")
    print(f"      AZURE_PAT=<your-token>")
else:
    print(f"\n{'='*70}")
    print(f"✅ Found {len(all_work_items)} ticket(s) for {USER_NAME}")
    print(f"{'='*70}\n")
    
    for idx, (project, item) in enumerate(all_work_items, 1):
        item_id = item['id']
        print(f"{idx}. Work Item #{item_id} ({project})")
        
        # Try to get detailed info
        details = get_work_item_details(project, item_id)
        if details:
            fields = details.get('fields', {})
            print(f"   Title: {fields.get('System.Title', 'N/A')}")
            print(f"   Type: {fields.get('System.WorkItemType', 'N/A')}")
            print(f"   State: {fields.get('System.State', 'N/A')}")
            print(f"   Priority: {fields.get('System.Priority', 'N/A')}")
            print(f"   Assigned To: {fields.get('System.AssignedTo', 'N/A')}")
            print(f"   URL: https://dev.azure.com/{ORG}/{project}/_workitems/edit/{item_id}")
        print()
